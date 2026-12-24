import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { buildIcsContent, googleCalendarUrl, sessionCalendarEvent, type CalendarEvent } from "@/lib/calendar";
import { buildSessionEmailExtras } from "@/lib/sessionEmailContext";
import { sendPushToUser } from "@/lib/push-server";
import { REPLY_TO, page, box, label, button, h1, hey, msg, row } from "@/lib/stretchy-email";
import { logEmail } from "@/lib/emailLog";
import { subjectDate, formatDay, formatTime } from "@/lib/sessionTimes";
import { relativeDay } from "@/lib/relativeDay";

const HQ_FROM = "Stretchy HQ <hello@stretchyyoga.co.nz>";
const HQ_EMAIL = "kimberley@stretchyyoga.co.nz";

function getAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

function fmtDate(startsAt: string): string {
  const d = new Date(startsAt);
  return (
    d.toLocaleDateString("en-NZ", { timeZone: "Pacific/Auckland", weekday: "long", day: "numeric", month: "long" }) +
    " at " +
    d.toLocaleTimeString("en-NZ", { timeZone: "Pacific/Auckland", hour: "numeric", minute: "2-digit", hour12: true })
  );
}

// Notifies a teacher/GEM the moment they're assigned to a session — email (with
// a calendar file + Google Calendar link) plus a push. Fire-and-forget.
export async function notifyHostScheduled({
  hostId,
  role,
  session,
}: {
  hostId: string;
  role: "teacher" | "gem";
  session: {
    id?: string;
    title: string;
    startsAt: string;
    endsAt: string;
    locationName: string;
    locationAddress?: string | null;
    style?: string | null;
    socialStretchVenue?: string | null;
    venueHandle?: string | null;
    socialVenueHandle?: string | null;
  };
}) {
  try {
    const admin = getAdmin();
    const { data: host } = await admin.from("hosts").select("name, email, auth_user_id").eq("id", hostId).single();
    if (!host) return;

    const firstName = host.name?.split(" ")[0] ?? "there";
    const roleLabel = role === "teacher" ? "teaching" : "GEM-ing";
    const dateStr = fmtDate(session.startsAt);
    const location = session.locationAddress || session.locationName;

    // Full invite (area, address, yoga time, teacher, GEM, notes) when we
    // know the session; otherwise the basic version.
    let calendarEvent: CalendarEvent = {
      title: session.title,
      startISO: session.startsAt,
      endISO: session.endsAt,
      location,
      description: `You're ${roleLabel} this one for Stretchy.`,
    };
    const sessionId = session.id;
    if (sessionId) {
      const { data: full } = await admin
        .from("sessions")
        .select("id, title, starts_at, ends_at, location_name, location_address, description, getting_there, what_to_bring, social_stretch_venue, social_stretch_note, host_id, gem_host_id, movement_type, duration_mins, venue_instagram, social_venue_instagram")
        .eq("id", sessionId)
        .single();
      if (full) {
        const extras = await buildSessionEmailExtras(admin, full);
        const ev = sessionCalendarEvent(full, { teacherName: extras.teacherName, gemName: extras.gemName, uidSuffix: role });
        calendarEvent = { ...ev, description: `You're ${roleLabel} this one.\n${ev.description}` };
      }
    }
    const calUrl = googleCalendarUrl(calendarEvent);
    const icsContent = buildIcsContent(calendarEvent);

    if (host.email && process.env.RESEND_API_KEY) {
      const html = page("blue", (sc) => `
        ${label(sc, "Stretchy HQ · You're scheduled")}
        ${h1(sc, "You're scheduled. 🗓")}
        ${hey(sc, firstName)}
        ${msg(sc, `You're down for ${roleLabel} this one.`)}
        ${box(sc, `${label(sc, "The session")}${row(sc, `<strong>${session.title}</strong>`)}${row(sc, `🗓 ${dateStr}`)}${row(sc, `📍 ${session.locationName}${session.venueHandle ? ` · ${session.venueHandle}` : ""}`)}${session.style ? row(sc, `🧘 ${session.style}`) : ""}${session.socialStretchVenue ? row(sc, `🌞 Social Stretch after at ${session.socialStretchVenue}${session.socialVenueHandle ? ` · ${session.socialVenueHandle}` : ""}`) : ""}`)}
        ${button(sc, calUrl, "Add to Google Calendar →")}
        ${msg(sc, "Using Apple Calendar or Outlook? Open the attached file instead.")}
        ${msg(sc, "Cheers,<br>Stretchy")}
      `);
      const resend = new Resend(process.env.RESEND_API_KEY);
      await resend.emails
        .send({
          from: HQ_FROM,
          to: host.email,
          bcc: HQ_EMAIL,
          reply_to: REPLY_TO,
          subject: `${subjectDate(session.startsAt)}You're scheduled: ${session.title}`,
          html,
          attachments: [
            {
              filename: `${session.title.replace(/\s+/g, "-").toLowerCase()}.ics`,
              content: Buffer.from(icsContent).toString("base64"),
            },
          ],
        })
        .catch((e) => { console.error("Session-assigned email error:", e); return { error: e }; })
        .then((r) => logEmail({
          sessionId: (session as { id?: string }).id,
          recipient: host.email!,
          emailType: `host_scheduled_${role}`,
          subject: `${subjectDate(session.startsAt)}You're scheduled: ${session.title}`,
          resendId: (r as { data?: { id?: string } })?.data?.id ?? null,
          status: (r as { error?: unknown })?.error ? "error" : "sent",
          error: (r as { error?: unknown })?.error ? String((r as { error?: unknown }).error) : null,
        }));
    }

    if (host.auth_user_id) {
      await sendPushToUser(host.auth_user_id, {
        title: "You're scheduled",
        body: `${session.title} — ${dateStr}`,
        url: "/host/home",
      }).catch((e) => console.error("Session-assigned push error:", e));
    }
  } catch (e) {
    console.error("notifyHostScheduled error:", e);
  }
}

// Notifies a teacher/GEM when their session is cancelled. Skips the HQ
// placeholder host (unassigned sessions default to Kimberley's record).
export async function notifyHostCancelled({
  hostId,
  role,
  session,
}: {
  hostId: string;
  role: "teacher" | "gem";
  session: { title: string; startsAt: string; locationName: string };
}) {
  try {
    const admin = getAdmin();
    const { data: host } = await admin.from("hosts").select("name, email, auth_user_id").eq("id", hostId).single();
    if (!host || host.email === HQ_EMAIL) return;

    const firstName = host.name?.split(" ")[0] ?? "there";
    const roleLabel = role === "teacher" ? "teaching" : "GEM-ing";
    const dateStr = fmtDate(session.startsAt);

    if (host.email && process.env.RESEND_API_KEY) {
      const html = page("cream", (sc) => `
        ${label(sc, "Stretchy HQ · Cancelled")}
        ${h1(sc, "This one's off. 💛")}
        ${hey(sc, firstName)}
        ${msg(sc, `Heads up — this one's been cancelled. You were ${roleLabel} it. Nothing you need to do — just remove it from your calendar.`)}
        ${box(sc, `${row(sc, `<strong>${session.title}</strong>`)}${row(sc, `🗓 ${dateStr}`)}${row(sc, `📍 ${session.locationName}`)}`)}
        ${msg(sc, "Cheers,<br>Stretchy")}
      `, { highlight: false });
      const resend = new Resend(process.env.RESEND_API_KEY);
      await resend.emails
        .send({ from: HQ_FROM, to: host.email, bcc: HQ_EMAIL, reply_to: REPLY_TO, subject: `Cancelled: ${session.title}`, html })
        .catch((e) => { console.error("Session-cancelled email error:", e); return { error: e }; })
        .then((r) => logEmail({
          sessionId: (session as { id?: string }).id,
          recipient: host.email!,
          emailType: `host_cancelled_${role}`,
          subject: `Cancelled: ${session.title}`,
          resendId: (r as { data?: { id?: string } })?.data?.id ?? null,
          status: (r as { error?: unknown })?.error ? "error" : "sent",
          error: (r as { error?: unknown })?.error ? String((r as { error?: unknown }).error) : null,
        }));
    }

    if (host.auth_user_id) {
      await sendPushToUser(host.auth_user_id, {
        title: "Session cancelled",
        body: `${session.title} — ${dateStr} — no longer happening`,
        url: "/host/home",
      }).catch((e) => console.error("Session-cancelled push error:", e));
    }
  } catch (e) {
    console.error("notifyHostCancelled error:", e);
  }
}

// The weather call for an outdoor pop-up (lib/weatherCall.ts): on, called off,
// or moved. A moved one carries the same calendar entry, so it updates the
// date in their calendar rather than adding a second.
export async function notifyHostWeather({ hostId, role, call, id, oldStartsAt }: {
  hostId: string;
  role: "teacher" | "gem";
  call: "on" | "off" | "moved";
  id: string;
  /** When it was on. For "moved" the session itself now has the new date. */
  oldStartsAt: string;
}) {
  try {
    const admin = getAdmin();
    const [{ data: host }, { data: s }] = await Promise.all([
      admin.from("hosts").select("name, email, auth_user_id").eq("id", hostId).single(),
      admin.from("sessions").select("id, title, starts_at, ends_at, location_name, location_address, description, getting_there, what_to_bring, social_stretch_venue, social_stretch_note, host_id, gem_host_id, movement_type, duration_mins, venue_instagram, social_venue_instagram").eq("id", id).single(),
    ]);
    // HQ gets its own summary (Kimberley is often the GEM).
    if (!host || !s || host.email === HQ_EMAIL) return;
    const day = relativeDay(oldStartsAt);
    const Day = day.charAt(0).toUpperCase() + day.slice(1);
    const newDate = `${formatDay(s.starts_at)}, ${formatTime(s.starts_at)}`;
    const subject = call === "on" ? `We're on for ${day}: ${s.title}` : call === "off" ? `${Day} is called off: ${s.title}` : `${Day} is moving to ${formatDay(s.starts_at)}: ${s.title}`;

    if (host.email && process.env.RESEND_API_KEY) {
      const extras = await buildSessionEmailExtras(admin, s);
      const ev = sessionCalendarEvent(s, { teacherName: extras.teacherName, gemName: extras.gemName, uidSuffix: role });
      const html = page(call === "on" ? "olive" : "cream", (sc) => `
        ${label(sc, "Stretchy HQ · Weather call")}
        ${h1(sc, call === "on" ? `We're on for ${day}. ☀️` : call === "off" ? "Called off. 💛" : `New date: ${formatDay(s.starts_at)}. 🗓`)}
        ${hey(sc, host.name?.split(" ")[0] ?? "there")}
        ${msg(sc, call === "on"
          ? "The weather's looking good, so we're on. See you there."
          : call === "off"
          ? `The weather's not playing nice, so we've called off ${day === "today" || day === "tomorrow" ? `${day}'s session` : `the session on ${day}`}. Everyone booked has been told. Nothing you need to do, just take it out of your calendar.`
          : `The weather's not playing nice, so we're moving to <strong>${newDate}</strong>. Everyone booked has been told. <strong>Can't make the new date? Reply and let us know.</strong>`)}
        ${box(sc, `${row(sc, `<strong>${s.title}</strong>`)}${row(sc, `🗓 ${call === "moved" ? newDate : `${formatDay(oldStartsAt)}, ${formatTime(oldStartsAt)}`}`)}${row(sc, `📍 ${s.location_name}`)}`)}
        ${call === "moved" ? button(sc, googleCalendarUrl(ev), "Add the new date to Google Calendar →") + msg(sc, "Using Apple Calendar or Outlook? Open the attached file instead.") : ""}
        ${msg(sc, "Cheers,<br>Stretchy")}
      `, { highlight: false });
      const r = await new Resend(process.env.RESEND_API_KEY).emails
        .send({
          from: HQ_FROM, to: host.email, bcc: HQ_EMAIL, reply_to: REPLY_TO, subject, html,
          ...(call === "moved" ? { attachments: [{ filename: "stretchy-session.ics", content: Buffer.from(buildIcsContent(ev)).toString("base64") }] } : {}),
        })
        .catch((e) => ({ data: null, error: e }));
      await logEmail({ sessionId: id, recipient: host.email, emailType: `host_weather_${call}`, subject, resendId: r.data?.id ?? null, status: r.error ? "error" : "sent", error: r.error ? String((r.error as { message?: string }).message ?? r.error) : null });
    }
    if (host.auth_user_id) {
      await sendPushToUser(host.auth_user_id, { title: subject, body: call === "moved" ? `New date: ${newDate}` : `${s.title} at ${s.location_name}`, url: "/host/home" }).catch(console.error);
    }
  } catch (e) {
    console.error("notifyHostWeather error:", e);
  }
}
