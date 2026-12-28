import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/lib/adminAuth";
import { HQ_EMAIL, APP_URL } from "@/lib/stretchy-email";
import { notifyHQ } from "@/lib/notifyLifecycle";
import { upcomingGroups, matchGroup, renderHeadsUp, sendHeadsUp, headsUpType } from "@/lib/suggestionHeadsUp";

// Emails go one at a time (rate limit), so allow time for a long list.
export const maxDuration = 60;

function getAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { global: { fetch: (url, options) => fetch(url, { ...options, cache: "no-store" }) } }
  );
}

// GET /api/admin/suggestions/heads-up — the upcoming session groups, who has
// already been told about each, and the best-guess group for each suggestion.
export async function GET(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;
  const admin = getAdmin();
  const [groups, { data: log }, { data: suggestions }] = await Promise.all([
    upcomingGroups(admin),
    admin.from("email_log").select("recipient, email_type, created_at").like("email_type", "suggestion_heads_up_%").eq("status", "sent").order("created_at", { ascending: true }),
    admin.from("suggestions").select("id, preferred_neighbourhood, preferred_time"),
  ]);
  const sent: Record<string, string[]> = {};
  for (const g of groups) sent[g.key] = (log ?? []).filter((l) => l.email_type === headsUpType(g.key)).map((l) => (l.recipient ?? "").toLowerCase());
  // When each person was last told, so HQ can see before emailing them again.
  const sentAt: Record<string, Record<string, string>> = {};
  for (const g of groups) sentAt[g.key] = Object.fromEntries((log ?? []).filter((l) => l.email_type === headsUpType(g.key)).map((l) => [(l.recipient ?? "").toLowerCase(), l.created_at as string]));
  const options = groups.map((g) => ({ key: g.key, title: g.title, count: g.sessions.length, firstAt: g.sessions[0].starts_at }));
  const suggested: Record<string, string | null> = {};
  for (const s of suggestions ?? []) suggested[s.id] = matchGroup(s.preferred_neighbourhood, s.preferred_time, options);
  return NextResponse.json({ groups: options, sent, sentAt, suggested });
}

// POST /api/admin/suggestions/heads-up — { mode, suggestionId, groupKey, emails? }
//   preview → the email as it will look
//   test    → one copy to HQ only
//   send    → to the ticked people on this suggestion who asked to hear,
//             skipping anyone already told about these sessions, unless HQ
//             ticked them on purpose (again: their emails). HQ then gets
//             a copy of the email and a receipt of who it went to.
export async function POST(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;
  const b = await request.json().catch(() => ({}));
  const admin = getAdmin();
  const group = (await upcomingGroups(admin)).find((g) => g.key === b.groupKey);
  if (!group) return NextResponse.json({ error: "Those sessions aren’t on the schedule." }, { status: 400 });

  if (b.mode === "preview") return NextResponse.json({ ok: true, ...renderHeadsUp(group) });
  if (b.mode === "test") {
    const ok = await sendHeadsUp(group, HQ_EMAIL, "Kimberley", "suggestion_test");
    return ok ? NextResponse.json({ ok: true, to: HQ_EMAIL }) : NextResponse.json({ error: "Couldn’t send the test." }, { status: 500 });
  }
  if (b.mode !== "send" || typeof b.suggestionId !== "string" || !Array.isArray(b.emails)) {
    return NextResponse.json({ error: "Nothing to send." }, { status: 400 });
  }

  // Only people on this suggestion who asked to hear; the browser isn't trusted for the list.
  const { data: contacts } = await admin.from("suggestion_contacts").select("name, email, notify").eq("suggestion_id", b.suggestionId).eq("notify", true);
  const { data: log } = await admin.from("email_log").select("recipient").eq("email_type", headsUpType(group.key)).eq("status", "sent");
  const told = new Set((log ?? []).map((l) => (l.recipient ?? "").toLowerCase()));
  const ticked = new Set(b.emails.map((e: unknown) => String(e).toLowerCase()));
  const again = new Set((Array.isArray(b.again) ? b.again : []).map((e: unknown) => String(e).toLowerCase()));
  const seen = new Set<string>();
  const to = (contacts ?? []).filter((c) => {
    const e = (c.email ?? "").toLowerCase();
    if (!e || !ticked.has(e) || (told.has(e) && !again.has(e)) || seen.has(e)) return false;
    seen.add(e);
    return true;
  });

  const sent: string[] = [];
  const failed: string[] = [];
  for (const c of to) {
    (await sendHeadsUp(group, c.email, c.name)) ? sent.push(c.email) : failed.push(c.email);
    await new Promise((r) => setTimeout(r, 600)); // stay under the email provider's rate limit
  }
  if (sent.length + failed.length > 0) {
    const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    if (sent.length > 0) await sendHeadsUp(group, HQ_EMAIL, "Kimberley", "suggestion_copy", undefined, "[Your copy] ");
    await new Promise((r) => setTimeout(r, 600));
    const when = new Date().toLocaleString("en-NZ", { timeZone: "Pacific/Auckland", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true });
    await notifyHQ({
      subject: `Heads-up receipt: ${group.title}, sent to ${sent.length}`,
      kicker: "Stretchy HQ · Heads-up receipt",
      heading: sent.length > 0 ? `Sent to ${sent.length} ${sent.length === 1 ? "person" : "people"}. ✅` : "Nothing went out.",
      rows: [
        `<strong>${esc(group.title)}</strong>`,
        `Sent ${when}.`,
        ...sent.map((e) => `✅ ${esc(e)}`),
        ...failed.map((e) => `⚠️ ${esc(e)}: didn’t go through. They’re still ticked in HQ, so you can try again.`),
      ],
      cta: { href: `${APP_URL}/admin/suggestions`, text: "Open Future sessions" },
    });
  }
  return NextResponse.json({ ok: true, sent, failed, skipped: b.emails.length - to.length });
}
