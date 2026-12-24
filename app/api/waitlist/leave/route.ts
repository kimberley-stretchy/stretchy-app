import { NextRequest, NextResponse } from "next/server";
import { serviceClient } from "@/lib/routeAuth";
import { leaveWaitlistByToken } from "@/lib/waitlist";

// POST /api/waitlist/leave { token } — "Leave the waitlist" from an email. No
// login: the token in the link is theirs alone. The page asks for a tap first,
// because some mail apps open every link to check it.
export async function POST(request: NextRequest) {
  const { token } = await request.json().catch(() => ({}));
  const ok = typeof token === "string" && (await leaveWaitlistByToken(serviceClient(), token));
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "That didn’t work." }, { status: 400 });
}
