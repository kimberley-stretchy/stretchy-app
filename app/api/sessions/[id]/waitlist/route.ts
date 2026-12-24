import { NextRequest, NextResponse } from "next/server";
import { signedInUser, serviceClient } from "@/lib/routeAuth";
import { joinWaitlist, leaveWaitlist } from "@/lib/waitlist";

// POST   /api/sessions/[id]/waitlist → join the waitlist for a full pop-up
// DELETE /api/sessions/[id]/waitlist → leave it
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await signedInUser(request);
  if (!user) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const { id } = await params;
  const admin = serviceClient();

  // Someone who's never booked has no profile row yet: we need it for their email.
  const { data: me } = await admin.from("attendees").select("id").eq("auth_user_id", user.id).maybeSingle();
  if (!me && user.email) {
    await admin.from("attendees").insert({
      auth_user_id: user.id,
      name: user.user_metadata?.full_name ?? user.email.split("@")[0],
      email: user.email,
      avatar_url: user.user_metadata?.avatar_url ?? null,
    });
  }

  const r = await joinWaitlist(admin, id, user.id);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ onWaitlist: true });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await signedInUser(request);
  if (!user) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const { id } = await params;
  await leaveWaitlist(serviceClient(), id, user.id);
  return NextResponse.json({ onWaitlist: false });
}
