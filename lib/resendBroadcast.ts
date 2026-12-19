import { FROM, REPLY_TO } from "@/lib/stretchy-email";

// Newsletters go out as Resend Broadcasts (to the marketing Audience, with Resend
// handling unsubscribes). Done via the REST API so we don't have to bump the SDK
// major version and risk the transactional send path. Best-effort return shapes;
// callers surface errors to HQ.

const API = "https://api.resend.com";

function key(): string | null {
  return process.env.RESEND_API_KEY ?? null;
}

// Create a broadcast for the Audience, then send it now — or at scheduledAt
// (ISO 8601) if given, in which case Resend holds it until then. Returns the
// broadcast id.
export async function sendBroadcast(opts: {
  audienceId: string;
  subject: string;
  html: string;
  name?: string;
  scheduledAt?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const k = key();
  if (!k) return { ok: false, error: "RESEND_API_KEY missing" };
  const headers = { Authorization: `Bearer ${k}`, "Content-Type": "application/json" };
  try {
    const createRes = await fetch(`${API}/broadcasts`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        audience_id: opts.audienceId,
        from: FROM,
        reply_to: REPLY_TO,
        subject: opts.subject,
        html: opts.html,
        name: opts.name ?? opts.subject,
      }),
    });
    const created = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !created?.id) {
      return { ok: false, error: created?.message || `Create failed (HTTP ${createRes.status})` };
    }
    const sendRes = await fetch(`${API}/broadcasts/${created.id}/send`, {
      method: "POST",
      headers,
      body: JSON.stringify(opts.scheduledAt ? { scheduled_at: opts.scheduledAt } : {}),
    });
    if (!sendRes.ok) {
      const e = await sendRes.json().catch(() => ({}));
      // Don't leave an orphaned draft behind if scheduling/sending was refused.
      await fetch(`${API}/broadcasts/${created.id}`, { method: "DELETE", headers }).catch(() => {});
      return { ok: false, id: created.id, error: e?.message || `Send failed (HTTP ${sendRes.status})` };
    }
    return { ok: true, id: created.id };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

// Count the Audience so a send receipt can say how many it went to. Broadcasts
// deliver to SUBSCRIBED contacts, so that's the number that matters.
export async function getAudienceCount(audienceId: string): Promise<{ total: number; subscribed: number } | null> {
  const k = key();
  if (!k) return null;
  try {
    const res = await fetch(`${API}/audiences/${audienceId}/contacts`, {
      headers: { Authorization: `Bearer ${k}` },
    });
    if (!res.ok) return null;
    const body = await res.json().catch(() => ({}));
    const rows: { unsubscribed?: boolean }[] = body?.data ?? [];
    const subscribed = rows.filter((r) => !r.unsubscribed).length;
    return { total: rows.length, subscribed };
  } catch {
    return null;
  }
}

// Send a one-off test of the newsletter to a single address (a normal email, not
// a broadcast) so HQ can preview it in a real inbox before sending to everyone.
export async function sendTestNewsletter(to: string, subject: string, html: string): Promise<{ ok: boolean; error?: string }> {
  const k = key();
  if (!k) return { ok: false, error: "RESEND_API_KEY missing" };
  try {
    // The unsubscribe merge tag only resolves inside a broadcast — strip it for the test.
    const testHtml = html.replace(/\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/g, "#");
    const res = await fetch(`${API}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to, reply_to: REPLY_TO, subject: `[TEST] ${subject}`, html: testHtml }),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      return { ok: false, error: e?.message || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

// The Audience's name, so HQ can show which list a send is going to.
export async function getAudienceName(audienceId: string): Promise<string | null> {
  const k = key();
  if (!k) return null;
  try {
    const res = await fetch(`${API}/audiences/${audienceId}`, { headers: { Authorization: `Bearer ${k}` } });
    if (!res.ok) return null;
    const body = await res.json().catch(() => ({}));
    return typeof body?.name === "string" ? body.name : null;
  } catch {
    return null;
  }
}

export type ScheduledBroadcast = { id: string; name: string; scheduledAt: string; audienceId: string | null };

// Resend returns Postgres-style times ("2026-10-19 18:00:00+00"), which Safari
// can't parse — normalise to ISO 8601.
function toIso(t: string): string {
  const d = new Date(t.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  return isNaN(d.getTime()) ? t : d.toISOString();
}

// Broadcasts queued for later (not yet sent), soonest first.
export async function listScheduledBroadcasts(): Promise<ScheduledBroadcast[] | null> {
  const k = key();
  if (!k) return null;
  try {
    const res = await fetch(`${API}/broadcasts`, { headers: { Authorization: `Bearer ${k}` }, cache: "no-store" });
    if (!res.ok) return null;
    const body = await res.json().catch(() => ({}));
    const rows: { id: string; name?: string; status?: string; audience_id?: string | null; scheduled_at?: string | null; sent_at?: string | null }[] = body?.data ?? [];
    return rows
      .filter((b) => b.status === "queued" || b.status === "scheduled" || (!!b.scheduled_at && !b.sent_at && b.status !== "sent" && b.status !== "draft"))
      .filter((b) => !!b.scheduled_at)
      .map((b) => ({ id: b.id, name: b.name ?? "Newsletter", scheduledAt: toIso(b.scheduled_at as string), audienceId: b.audience_id ?? null }))
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  } catch {
    return null;
  }
}

// Cancel a scheduled broadcast. Resend only deletes not-yet-sent broadcasts,
// and deleting a scheduled one cancels its delivery.
export async function cancelBroadcast(id: string): Promise<{ ok: boolean; error?: string }> {
  const k = key();
  if (!k) return { ok: false, error: "RESEND_API_KEY missing" };
  try {
    const res = await fetch(`${API}/broadcasts/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${k}` } });
    if (res.ok) return { ok: true };
    const e = await res.json().catch(() => ({}));
    return { ok: false, error: e?.message || `Cancel failed (HTTP ${res.status})` };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

/** Where a broadcast is up to: its status and list, "gone" if it's been deleted, null if Resend couldn't say. */
async function broadcastState(id: string): Promise<{ status: string; audienceId: string | null } | "gone" | null> {
  const k = key();
  if (!k) return null;
  try {
    const res = await fetch(`${API}/broadcasts/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${k}` }, cache: "no-store" });
    if (res.status === 404) return "gone";
    if (!res.ok) return null;
    const b = await res.json().catch(() => null);
    return b?.status ? { status: b.status, audienceId: b.audience_id ?? null } : null;
  } catch {
    return null;
  }
}

/**
 * Change a scheduled newsletter (its words, its time, or both). The new version
 * is queued first and the old one removed second, so there's always exactly one
 * to go out: if the old one can't be removed, the new one is taken back.
 */
export async function replaceScheduled(oldId: string, next: { subject: string; html: string; scheduledAt: string }): Promise<{ ok: boolean; id?: string; audienceId?: string; error?: string }> {
  const old = await broadcastState(oldId);
  if (old === null) return { ok: false, error: "Couldn't reach Resend just now. Nothing has changed: the original is still scheduled. Try again in a minute." };
  if (old === "gone") return { ok: false, error: "That newsletter isn't scheduled any more, so nothing was changed. Refresh the page to see what's queued." };
  if (old.status !== "scheduled") return { ok: false, error: "That newsletter is already going out or sent, so it can't be changed." };
  if (!old.audienceId) return { ok: false, error: "Couldn't tell which list that newsletter goes to, so nothing was changed." };

  const created = await sendBroadcast({ audienceId: old.audienceId, subject: next.subject, html: next.html, name: next.subject, scheduledAt: next.scheduledAt });
  if (!created.ok || !created.id) return { ok: false, error: `Couldn't save the changes, so the original is still scheduled as it was. (${created.error ?? "Unknown error"})` };

  const removed = await cancelBroadcast(oldId);
  // The removal may have worked even if its reply got lost, so check before undoing.
  if (removed.ok || (await broadcastState(oldId)) === "gone") return { ok: true, id: created.id, audienceId: old.audienceId };

  const undone = await cancelBroadcast(created.id);
  return {
    ok: false,
    error: undone.ok || (await broadcastState(created.id)) === "gone"
      ? "Couldn't swap in the changes, so the original still goes out as it was."
      : "IMPORTANT: both the old and new versions may be queued. Refresh this page and cancel one under SCHEDULED so it doesn't send twice.",
  };
}

// ── Sent newsletters, read back from Resend (HQ → Newsletters → SENT) ───────
// Resend keeps the exact HTML of every broadcast, so HQ can show what people
// actually received, even after the sessions in it have passed.
export type SentBroadcast = { id: string; name: string; status: string; when: string | null };

export async function listSentBroadcasts(): Promise<SentBroadcast[] | null> {
  const k = key();
  if (!k) return null;
  try {
    const res = await fetch(`${API}/broadcasts`, { headers: { Authorization: `Bearer ${k}` }, cache: "no-store" });
    if (!res.ok) return null;
    const body = await res.json().catch(() => ({}));
    const rows: { id: string; name?: string; status?: string; scheduled_at?: string | null; sent_at?: string | null; created_at?: string }[] = body?.data ?? [];
    return rows
      .filter((b) => b.status === "sent" || b.status === "queued" || b.status === "scheduled")
      .map((b) => {
        const t = b.sent_at ?? b.scheduled_at ?? b.created_at ?? null;
        return { id: b.id, name: b.name ?? "Newsletter", status: b.status ?? "sent", when: t ? toIso(t) : null };
      })
      .sort((a, b) => (b.when ?? "").localeCompare(a.when ?? ""));
  } catch {
    return null;
  }
}

export async function getBroadcast(id: string): Promise<{ subject: string; html: string } | null> {
  const k = key();
  if (!k) return null;
  try {
    const res = await fetch(`${API}/broadcasts/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${k}` }, cache: "no-store" });
    if (!res.ok) return null;
    const b = await res.json().catch(() => null);
    if (!b?.html) return null;
    return { subject: b.subject ?? b.name ?? "Newsletter", html: b.html };
  } catch {
    return null;
  }
}
