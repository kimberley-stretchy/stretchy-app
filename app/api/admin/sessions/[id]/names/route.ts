import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { serviceClient } from "@/lib/routeAuth";
import { sendNamesList } from "@/lib/notifyVenue";

// POST /api/admin/sessions/[id]/names — send the café today's first names now.
// (It also goes by itself once joining closes, 30 minutes before.)
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;
  const { id } = await params;
  const r = await sendNamesList(serviceClient(), id);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
