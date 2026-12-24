import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";
import { popupOf } from "@/lib/popup";
import { finalCharge } from "@/lib/sessionTimes";
import { sendAttendeeBatch, sendAttendeeEmail } from "@/lib/stretchy-email";
import { buildSessionEmailExtras } from "@/lib/sessionEmailContext";
import { sendPushToUsers } from "@/lib/push-server";

// ─────────────────────────────────────────────────────────────────────────────
// The waitlist for a full pop-up (KINSHIP_POPUPS_BRIEF.md section 2).
//
//   Full            → "Join the waitlist" instead of "Hold my place"
//   A place opens   → everyone waiting is emailed once; first to hold it gets it
//   It fills again  → everyone still waiting is ready to be told next time
//   They hold a place, leave, or the session's been → taken off the list
//
// syncWaitlist() works all of that out from the session as it is right now, so
// it can be called after anything that changes the numbers, any number of
// times. The 15-minute session check calls it too, as a safety net. It never
// throws, and does nothing until the migration has been run.
// ─────────────────────────────────────────────────────────────────────────────

const SESSION_COLS =
  "id, title, starts_at, state, is_draft, max_attendees, location_name, social_stretch_venue, host_id, gem_host_id, movement_type, duration_mins, getting_there, venue_instagram, social_venue_instagram, popup";

export const BEATEN_TO_IT = "Someone just beat you to it. You’re still on the waitlist, and we’ll email you if another place opens up.";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function load(admin: SupabaseClient, sessionId: string): Promise<{ s: Row; held: number } | null> {
  const [{ data: s }, { data: holds }] = await Promise.all([
    admin.from("sessions").select(SESSION_COLS).eq("id", sessionId).maybeSingle(),
    admin.from("holds").select("quantity").eq("session_id", sessionId).eq("state", "active"),
  ]);
  return s ? { s: s as Row, held: (holds ?? []).reduce((n, h) => n + (h.quantity ?? 1), 0) } : null;
}

const joinable = (s: Row, now: Date) =>
  !s.is_draft && (s.state === "open" || s.state === "confirmed") && now < finalCharge(s.starts_at);

async function emailBase(admin: SupabaseClient, s: Row) {
  const extras = await buildSessionEmailExtras(admin, s, s.id);
  return { sessionTitle: s.title as string, date: "", sessionId: s.id as string, venue: s.location_name ?? undefined, socialStretchVenue: s.social_stretch_venue ?? undefined, ...extras };
}
const firstName = (n?: string | null) => (n && !n.includes("@") ? n.trim().split(/\s+/)[0] : "") || "there";

export async function onWaitlist(admin: SupabaseClient, sessionId: string, userId: string): Promise<boolean> {
  const { data } = await admin.from("session_waitlist").select("id").eq("session_id", sessionId).eq("user_id", userId).maybeSingle();
  return !!data;
}

export async function joinWaitlist(admin: SupabaseClient, sessionId: string, userId: string, now = new Date()) {
  const loaded = await load(admin, sessionId);
  if (!loaded || !popupOf(loaded.s) || loaded.s.is_draft) return { error: "Session not found", status: 404 } as const;
  const { s, held } = loaded;
  if (s.state === "cancelled") return { error: "This one’s been called off.", status: 400 } as const;
  if (!joinable(s, now)) return { error: "Joining has closed for this one.", status: 400 } as const;
  if (held < s.max_attendees) return { error: "Good news: there’s room. Refresh the page and hold your place.", status: 409 } as const;
  const { data: mine } = await admin.from("holds").select("id").eq("session_id", sessionId).eq("user_id", userId).eq("state", "active").maybeSingle();
  if (mine) return { error: "You’re already holding a place.", status: 400 } as const;
  if (await onWaitlist(admin, sessionId, userId)) return { ok: true } as const;

  const leave_token = randomUUID();
  const { error } = await admin.from("session_waitlist").insert({ session_id: sessionId, user_id: userId, leave_token });
  if (error) {
    if ((error as { code?: string }).code === "23505") return { ok: true } as const; // a double tap
    console.error("Waitlist join error:", error);
    return { error: "We couldn’t add you just now. Please try again.", status: 500 } as const;
  }
  const { data: a } = await admin.from("attendees").select("name, email").eq("auth_user_id", userId).maybeSingle();
  if (a?.email) {
    await sendAttendeeEmail("waitlist_joined", { ...(await emailBase(admin, s)), to: a.email, name: firstName(a.name), leaveToken: leave_token }).catch(console.error);
  }
  return { ok: true } as const;
}

export async function leaveWaitlist(admin: SupabaseClient, sessionId: string, userId: string) {
  await admin.from("session_waitlist").delete().eq("session_id", sessionId).eq("user_id", userId);
}

/** The "Leave the waitlist" link in the emails: no login needed. */
export async function leaveWaitlistByToken(admin: SupabaseClient, token: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return false;
  const { error } = await admin.from("session_waitlist").delete().eq("leave_token", token);
  return !error; // already off the list is fine too
}

/** Bring one session's waitlist up to date. Returns how many people were told about a place. */
export async function syncWaitlist(admin: SupabaseClient, sessionId: string, now = new Date()): Promise<number> {
  try {
    const { data: rows, error } = await admin.from("session_waitlist").select("id, user_id, leave_token, notified_at").eq("session_id", sessionId);
    if (error || !rows || rows.length === 0) return 0;
    const loaded = await load(admin, sessionId);
    if (!loaded) return 0;
    const { s, held } = loaded;

    // Been, or called off: nothing left to wait for.
    if (s.state === "cancelled" || new Date(s.starts_at) < now) {
      await admin.from("session_waitlist").delete().eq("session_id", sessionId);
      return 0;
    }
    if (!joinable(s, now)) return 0;

    // Anyone who's got a place comes off the list.
    const { data: mine } = await admin.from("holds").select("user_id").eq("session_id", sessionId).eq("state", "active").in("user_id", rows.map((r) => r.user_id));
    const holding = new Set((mine ?? []).map((h) => h.user_id));
    const done = rows.filter((r) => holding.has(r.user_id));
    if (done.length) await admin.from("session_waitlist").delete().in("id", done.map((r) => r.id));
    const waiting = rows.filter((r) => !holding.has(r.user_id));
    if (waiting.length === 0) return 0;

    // Full (again): ready for the next place.
    if (held >= s.max_attendees) {
      const told = waiting.filter((r) => r.notified_at).map((r) => r.id);
      if (told.length) await admin.from("session_waitlist").update({ notified_at: null }).in("id", told);
      return 0;
    }

    // There's a place. Mark first, so two runs at once can't both email someone.
    const { data: won } = await admin
      .from("session_waitlist")
      .update({ notified_at: now.toISOString() })
      .in("id", waiting.map((r) => r.id))
      .is("notified_at", null)
      .select("id, user_id, leave_token");
    if (!won || won.length === 0) return 0;

    const ids = won.map((r) => r.user_id);
    const { data: people } = await admin.from("attendees").select("auth_user_id, name, email").in("auth_user_id", ids);
    const base = await emailBase(admin, s);
    const res = await sendAttendeeBatch(
      (people ?? []).filter((p) => p.email).map((p) => ({
        type: "waitlist_place_open" as const,
        payload: { ...base, to: p.email as string, name: firstName(p.name), leaveToken: won.find((r) => r.user_id === p.auth_user_id)?.leave_token },
      }))
    );
    if (res.error && res.sent === 0) {
      // Didn't send: leave them ready so the next 15-minute check tries again.
      await admin.from("session_waitlist").update({ notified_at: null }).in("id", won.map((r) => r.id));
      return 0;
    }
    await sendPushToUsers(ids, { title: "A place just opened up 👀", body: `${s.title}: first in, first served.`, url: `/sessions/${s.id}?waitlist=1` }).catch(console.error);
    return won.length;
  } catch (e) {
    console.error(`syncWaitlist error for session ${sessionId}:`, e);
    return 0;
  }
}

/** Run by the session check: every session with someone waiting. */
export async function syncAllWaitlists(admin: SupabaseClient, now = new Date()): Promise<number> {
  const { data, error } = await admin.from("session_waitlist").select("session_id");
  if (error) return 0; // migration not run yet
  let told = 0;
  for (const id of Array.from(new Set((data ?? []).map((r) => r.session_id as string)))) told += await syncWaitlist(admin, id, now);
  return told;
}
