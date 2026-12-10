import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { listSentBroadcasts, getBroadcast, sendTestNewsletter } from "@/lib/resendBroadcast";

// Sent newsletters, straight from Resend (it keeps the exact email that went out).
//   GET                 → the list, newest first
//   GET ?id=…           → { subject, html } to view in HQ
//   POST { id, to }     → email a copy of exactly what went out (marked [TEST])

const validId = (id: unknown): id is string => typeof id === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(id);

export async function GET(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;
  const id = request.nextUrl.searchParams.get("id");
  if (id) {
    if (!validId(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
    const b = await getBroadcast(id);
    if (!b) return NextResponse.json({ error: "Couldn't load that newsletter from Resend." }, { status: 404 });
    // The unsubscribe link only works inside the real send.
    return NextResponse.json({ subject: b.subject, html: b.html.replace(/\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/g, "#") });
  }
  const sent = await listSentBroadcasts();
  return sent ? NextResponse.json({ sent }) : NextResponse.json({ error: "Couldn't reach Resend." }, { status: 502 });
}

export async function POST(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;
  const body = await request.json().catch(() => ({}));
  const to = typeof body.to === "string" ? body.to.trim() : "";
  if (!validId(body.id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return NextResponse.json({ error: "Enter an email address." }, { status: 400 });
  const b = await getBroadcast(body.id);
  if (!b) return NextResponse.json({ error: "Couldn't load that newsletter from Resend." }, { status: 404 });
  const r = await sendTestNewsletter(to, b.subject, b.html);
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: 500 });
}
