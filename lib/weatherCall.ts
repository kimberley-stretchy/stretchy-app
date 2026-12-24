import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { popupOf } from "@/lib/popup";
import { finalCharge, formatDay, formatTime } from "@/lib/sessionTimes";
import { sendAttendeeBatch, sendAttendeeEmail, type AttendeeEmailPayload } from "@/lib/stretchy-email";
import { buildSessionEmailExtras } from "@/lib/sessionEmailContext";
import { getHoldSummary, getAttendees } from "@/lib/sessionDecision";
import { callOffShouts } from "@/lib/shoutCancel";
import { giverOf } from "@/lib/shout";
import { notifyHostWeather } from "@/lib/notifyHostScheduled";
import { notifyVenueWeather } from "@/lib/notifyVenue";
import { notifyHQ } from "@/lib/notifyLifecycle";
import { sendPushToUsers } from "@/lib/push-server";
import { relativeDay } from "@/lib/relativeDay";

// ─────────────────────────────────────────────────────────────────────────────
// The weather call for an outdoor pop-up, made by hand in HQ the night before
// (KINSHIP_POPUPS_BRIEF.md section 2).
//
//   on     everyone's told we're on. Nothing else changes.
//   off    called off for good: every pending amount on a card is let go, all
//          places are released, and nobody is ever charged.
//   moved  everyone keeps their place on the new date. Pending amounts are let
//          go now and placed again 36 hours before the new date, and it's free
//          to cancel again until 24 hours before it.
//
// Everyone booked, the teacher, the GEM, the venue and HQ are told each time.
// The session row is changed FIRST with a "only if it's still as we saw it"
// update: a double tap can't send twice, and once it says cancelled or moved
// the charging job won't touch it, whatever happens after.
// ─────────────────────────────────────────────────────────────────────────────

export type WeatherCall = "on" | "off" | "moved";
export type WeatherResult = { ok: true; told: number; warning?: string } | { error: string; status: number };

/** The new date has to leave room for the usual 36-hour steps. */
export const MOVE_MIN_HOURS = 48;

export const WEATHER_MIGRATION_HINT =
  "The weather call needs one small database change first (lib/supabase/migrations/2026-12-24_popup_weather_names_waitlist.sql). Run it in the Supabase SQL editor, then try again.";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const firstName = (n?: string | null) => (n && !n.includes("@") ? n.trim().split(/\s+/)[0] : "") || "there";

export async function makeWeatherCall(
  admin: SupabaseClient,
  stripe: Stripe | null,
  sessionId: string,
  call: WeatherCall,
  newStartsAt?: string,
  now: Date = new Date()
): Promise<WeatherResult> {
  const { data } = await admin.from("sessions").select("*").eq("id", sessionId).maybeSingle();
  const s = data as Row | null;
  if (!s) return { error: "Session not found", status: 404 };
  const pop = popupOf(s);
  if (!pop?.outdoors) return { error: "The weather call is only for outdoor pop-ups.", status: 400 };
  if (!("weather_call" in s)) return { error: WEATHER_MIGRATION_HINT, status: 500 };
  if (s.is_draft) return { error: "This one isn't published yet, so there's nobody to tell.", status: 400 };
  if (s.state === "cancelled") return { error: "This one's already been called off.", status: 400 };
  if ((s.state !== "open" && s.state !== "confirmed") || now >= finalCharge(s.starts_at)) {
    return { error: "It's inside 30 minutes, so cards have been charged. Refund people in Stripe instead.", status: 400 };
  }

  const day = relativeDay(s.starts_at, now);
  if (call === "on" && day !== "today" && day !== "tomorrow") return { error: "You can say it's on from the day before.", status: 400 };
  if (call === "on" && s.weather_call?.call === "on") return { error: "You've already told everyone it's on.", status: 400 };

  const start = call === "moved" ? new Date(newStartsAt ?? "") : new Date(s.starts_at);
  if (call === "moved") {
    if (isNaN(start.getTime())) return { error: "Pick the new date and time.", status: 400 };
    if (start.getTime() - now.getTime() < MOVE_MIN_HOURS * 3600_000) return { error: `Pick a date at least ${MOVE_MIN_HOURS} hours away, so people have time to cancel for free.`, status: 400 };
    if (start.getTime() === new Date(s.starts_at).getTime()) return { error: "That's the date it's already on.", status: 400 };
  }

  // Who's coming, read before anything is released.
  const { count, userIds, spotsByUser, compUserIds, shoutFromByUser } = await getHoldSummary(admin, s.id);

  // ── 1. The session itself, once only ───────────────────────────────────────
  const stamp = { call, at: now.toISOString(), ...(call === "moved" ? { from: s.starts_at } : {}) };
  const length = s.ends_at ? new Date(s.ends_at).getTime() - new Date(s.starts_at).getTime() : (s.duration_mins ?? 60) * 60_000;
  const patch =
    call === "on" ? { weather_call: stamp }
    : call === "off" ? { weather_call: stamp, state: "cancelled", cancelled_at: now.toISOString() }
    : { weather_call: stamp, state: "open", starts_at: start.toISOString(), ends_at: new Date(start.getTime() + length).toISOString(), confirmed_at: null };
  let q = admin.from("sessions").update(patch).eq("id", s.id).eq("state", s.state).eq("starts_at", s.starts_at);
  if (call === "on") q = q.or("weather_call.is.null,weather_call->>call.neq.on");
  const { data: won, error } = await q.select("id");
  if (error) {
    console.error("Weather call update error:", error);
    return { error: "Couldn't save that. Nothing has been sent. Please try again.", status: 500 };
  }
  if (!won || won.length === 0) return { error: "This session has just changed. Refresh and try again.", status: 409 };

  // ── 2. Cards and places ────────────────────────────────────────────────────
  const stuck: string[] = [];
  let shouts = 0;
  if (call !== "on") {
    if (call === "moved") {
      // Start the countdown again for the new date. One column at a time, so a
      // missing one can't stop the rest.
      for (const col of ["confirmed_headcount", "keep_alive_at", "nudge_sent_at", "grace_started_at", "names_sent_at"]) {
        await admin.from("sessions").update({ [col]: null }).eq("id", s.id).then(undefined, () => {});
      }
    }
    const { data: holds } = await admin.from("holds").select("id, user_id, stripe_pi_id").eq("session_id", s.id).eq("state", "active");
    await Promise.all((holds ?? []).map(async (h) => {
      const gone = h.stripe_pi_id ? await letGo(stripe, h.stripe_pi_id) : true;
      if (!gone) stuck.push(h.stripe_pi_id as string);
      if (call === "moved") {
        // A pending amount that wouldn't let go stays on record: the 36-hour
        // card step looks at it again and swaps it for a fresh one.
        await admin.from("holds").update({ ...(gone ? { stripe_pi_id: null } : {}), card_failed_at: null, card_fail_reason: null, card_reminded_at: null }).eq("id", h.id);
      }
    }));
    if (call === "off") {
      await admin.from("holds").update({ state: "released" }).eq("session_id", s.id).eq("state", "active");
      shouts = await callOffShouts(admin, s.id).catch((e) => { console.error("Call off shouts error:", e); return 0; });
    }
  }

  // ── 3. Tell everyone booked ────────────────────────────────────────────────
  const extras = await buildSessionEmailExtras(admin, s, s.id);
  const base = { sessionTitle: s.title as string, date: "", sessionId: s.id as string, venue: s.location_name ?? undefined, socialStretchVenue: s.social_stretch_venue ?? undefined, ...extras, ...(call === "moved" ? { movedFrom: s.starts_at as string } : {}) };
  const type = call === "on" ? ("weather_on" as const) : call === "off" ? ("weather_off" as const) : ("weather_moved" as const);
  const people = await getAttendees(admin, userIds);
  const sent = await sendAttendeeBatch(people.filter((a) => a.email).map((a) => ({
    type,
    payload: { ...base, to: a.email as string, name: firstName(a.name), spots: spotsByUser.get(a.auth_user_id), isComp: compUserIds.has(a.auth_user_id), shoutFrom: shoutFromByUser.get(a.auth_user_id) },
  })));
  if (call === "moved") await tellGivers(admin, s, base);

  const short = pop.venueShort || s.location_name;
  await sendPushToUsers(userIds, call === "on"
    ? { title: `We're on for ${day} ☀️`, body: `${short}, ${formatTime(s.starts_at)}. BYO mat.`, url: `/hold/${s.id}`, requireInteraction: true }
    : call === "off"
    ? { title: `${cap(day)} at ${short} is called off`, body: "The weather's not playing nice. You won't be charged.", url: `/sessions/${s.id}`, requireInteraction: true }
    : { title: `${cap(day)} at ${short} is moving`, body: `New date: ${formatDay(start)}, ${formatTime(start)}. Your place is saved.`, url: `/hold/${s.id}`, requireInteraction: true }
  ).catch(console.error);

  // ── 4. The team, the venue and HQ ──────────────────────────────────────────
  const host = { id: s.id as string, oldStartsAt: s.starts_at as string };
  if (s.host_id) await notifyHostWeather({ hostId: s.host_id, role: "teacher", call, ...host }).catch(console.error);
  if (s.gem_host_id) await notifyHostWeather({ hostId: s.gem_host_id, role: "gem", call, ...host }).catch(console.error);
  const venueTold = await notifyVenueWeather(admin, s.id, call, s.starts_at, count);

  const sendProblem = sent.error ? "Some of the emails to people booked didn't send. Check People → Emails sent." : undefined;
  await notifyHQ({
    subject: `Weather call: ${s.title} is ${call === "on" ? "on ☀️" : call === "off" ? "called off" : `moving to ${formatDay(start)}`}`,
    scheme: call === "on" ? "olive" : "cream",
    kicker: "Stretchy HQ · Weather call",
    heading: call === "on" ? "We're on" : call === "off" ? "Called off" : `Moving to ${formatDay(start)}, ${formatTime(start)}`,
    sessionId: s.id,
    rows: [
      `<strong>${s.title}</strong> · was ${formatDay(s.starts_at)}, ${formatTime(s.starts_at)}`,
      `${count} place${count === 1 ? "" : "s"} held. <strong>${sent.sent}</strong> ${sent.sent === 1 ? "person" : "people"} emailed.`,
      ...(sendProblem ? [`⚠️ ${sendProblem}`] : []),
      `Teacher and GEM told. ${venueTold ? "Venue told." : "⚠️ <strong>The venue wasn't emailed</strong> (no contact on file, or it didn't send). Give them a call."}`,
      ...(call === "off" ? ["Nothing is charged. Pending amounts have been let go."] : []),
      ...(call === "moved" ? [`Pending amounts have been let go. Cards are checked again 36 hours before the new date. <strong>Check the teacher and venue can do it.</strong>`] : []),
      ...(shouts > 0 ? [`🎁 ${shouts} shouted place${shouts === 1 ? "" : "s"}: each giver has been asked to re-book or take a refund.`] : []),
      ...(stuck.length ? [`⚠️ Stripe didn't let go of ${stuck.length} pending amount${stuck.length === 1 ? "" : "s"}. Cancel ${stuck.length === 1 ? "it" : "them"} in Stripe: ${stuck.join(", ")}`] : []),
    ],
  });

  return { ok: true, told: sent.sent, ...(sendProblem ? { warning: sendProblem } : {}) };
}

const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

/** Release a pending amount. True if it's gone (including if it already was). */
async function letGo(stripe: Stripe | null, piId: string): Promise<boolean> {
  if (!stripe) return false;
  try {
    await stripe.paymentIntents.cancel(piId);
    return true;
  } catch (e) {
    const pi = await stripe.paymentIntents.retrieve(piId).catch(() => null);
    if (pi?.status === "canceled") return true;
    console.error(`Weather call: couldn't cancel PI ${piId}:`, e);
    return false;
  }
}

/** A shouted place nobody's claimed yet has only its giver to tell. */
async function tellGivers(admin: SupabaseClient, s: Row, base: Omit<AttendeeEmailPayload, "to" | "name">) {
  const { data: shouts } = await admin.from("shouts").select("id, giver_user_id, recipient_name").eq("session_id", s.id).eq("state", "paid");
  for (const sh of shouts ?? []) {
    const giver = await giverOf(admin, sh.giver_user_id);
    if (giver.email) await sendAttendeeEmail("weather_moved", { ...base, to: giver.email, name: giver.first, shoutTo: sh.recipient_name, shoutId: sh.id }).catch(console.error);
  }
}
