import type { SupabaseClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { page, h1, hey, msg, label, box, button, row, FROM, REPLY_TO, HQ_EMAIL, APP_URL, lockColours, type Scheme } from "@/lib/stretchy-email";
import { logEmail } from "@/lib/emailLog";
import { popupOf, popupPriceWith, freeCancelHours } from "@/lib/popup";

// The "It's on" heads-up: HQ → Future sessions → Email heads-up. Tells the people
// who asked to hear about a suggested session that it's now on the schedule,
// pulling the real dates, times and Social Stretch from the sessions themselves. A
// "group" is every upcoming session with the same title (Ōrākei | Morning).
// The email log records who got which group, so nobody is told twice.

const NZ = "Pacific/Auckland";
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const plain = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const tidy = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

type SessionRow = {
  id: string; title: string; starts_at: string; duration_mins: number | null; location_name: string | null;
  location_address: string | null; description: string | null; min_attendees: number;
  max_attendees?: number | null; bring_title?: string | null; popup?: unknown; teacher?: string | null;
  social_stretch_venue: string | null; social_stretch_note: string | null;
};
export type SessionGroup = { key: string; title: string; sessions: SessionRow[] };

/** The email log type for one group. */
export const headsUpType = (key: string) => `suggestion_heads_up_${key}`;

export async function upcomingGroups(admin: SupabaseClient): Promise<SessionGroup[]> {
  const { data } = await admin
    .from("sessions")
    .select("id, title, starts_at, duration_mins, location_name, location_address, description, min_attendees, max_attendees, bring_title, popup, social_stretch_venue, social_stretch_note, host:hosts!host_id(name, email)")
    .in("state", ["open", "confirmed"])
    .eq("is_draft", false)
    .gt("starts_at", new Date().toISOString())
    .order("starts_at", { ascending: true })
    .limit(500);
  const groups = new Map<string, SessionGroup>();
  for (const row of data ?? []) {
    const { host, ...rest } = row as unknown as SessionRow & { host?: { name: string | null; email: string | null } | null };
    // The HQ placeholder host means "no teacher yet": leave the name out.
    const s: SessionRow = { ...rest, teacher: host && host.email !== HQ_EMAIL ? host.name?.trim().split(/\s+/)[0] ?? null : null };
    const title = tidy(s.title);
    const key = plain(title).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const g = groups.get(key) ?? { key, title, sessions: [] };
    g.sessions.push(s);
    groups.set(key, g);
  }
  return Array.from(groups.values());
}

/** Best guess at which sessions answer a suggestion, e.g. "Saint Heliers & Eastern Bays · Evening" → St Heliers | Evening. */
export function matchGroup(neighbourhood: string | null, time: string | null, groups: { key: string; title: string }[]): string | null {
  const place = plain(neighbourhood ?? "").replace(/\bsaint\b/g, "st");
  const when = plain(time ?? "");
  const wantsEvening = when.includes("evening");
  const wantsMorning = when.includes("morning") || when.includes("am");
  const timed = (g: { title: string }) => {
    const t = plain(g.title);
    if (wantsEvening) return t.includes("evening");
    if (wantsMorning) return t.includes("morning");
    return true;
  };
  const area = (g: { title: string }) => plain(g.title).split("|")[0].trim();
  return (
    groups.find((g) => timed(g) && place.includes(area(g)))?.key ??
    // Ōrākei and St Heliers are both in the Eastern Bays.
    (place.includes("eastern") ? groups.find((g) => timed(g) && ["orakei", "st heliers"].includes(area(g)))?.key : undefined) ??
    null
  );
}

function day(iso: string) {
  return new Date(iso).toLocaleDateString("en-NZ", { timeZone: NZ, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
}
function time(iso: string) {
  return new Date(iso).toLocaleTimeString("en-NZ", { timeZone: NZ, hour: "numeric", minute: "2-digit", hour12: true }).replace(" ", "").toLowerCase();
}
function timeRange(s: SessionRow) {
  const end = new Date(new Date(s.starts_at).getTime() + (s.duration_mins ?? 60) * 60_000).toISOString();
  return `${time(s.starts_at).replace(/(am|pm)$/, "")}–${time(end)}`;
}
/** "next week", "this week", or the date itself. */
function startsPhrase(iso: string, now = new Date()) {
  const monday = (d: Date) => {
    const nz = new Date(d.toLocaleString("en-US", { timeZone: NZ }));
    nz.setHours(0, 0, 0, 0);
    nz.setDate(nz.getDate() - ((nz.getDay() + 6) % 7));
    return nz.getTime();
  };
  const weeks = Math.round((monday(new Date(iso)) - monday(now)) / (7 * 86_400_000));
  return weeks === 0 ? `this week (${day(iso)})` : weeks === 1 ? `next week (${day(iso)})` : `on ${day(iso)}`;
}
const SCHEMES: [string, string][] = [["herne", "purple"], ["orakei", "orange"], ["ponsonby", "dkblue"], ["heliers", "olive"]];

const SHOW = 6;

// Extras for particular groups (Kimberley, 28 Dec 2026): a banner at the top, the
// "What" line in our words, and a PS. Any group can have them; one that isn't
// listed looks as it always has.
type GroupExtras = { scheme?: string; hero: { file: string; alt: string }; what: string; ps: string };
const PS = "Bring a mate, it’s better with friends.";
const EXTRAS: Record<string, GroupExtras> = {
  "kinship-pop-up-takapuna": {
    hero: { file: "kinship-headsup-banner.jpg", alt: "Takapuna Saturday pop-ups. Kinship x Stretchy, 7.15am from 30 Jan." },
    what: "60 mins open-level vinyasa yoga, then coffee and chats",
    ps: PS,
  },
  "st-heliers-evening": {
    scheme: "orange",
    hero: { file: "st-heliers-evening-headsup-header.jpg", alt: "Evening Stretchy is back. Thursdays: St Heliers from 7 Jan, Ponsonby from 14 Jan." },
    what: "60 mins open-level vinyasa yoga, then drinks and chats",
    ps: PS,
  },
};
const heroOf = (x?: GroupExtras) => (x ? { src: `${APP_URL}/images/email/${x.hero.file}`, alt: x.hero.alt } : undefined);
const psLine = (sc: Scheme, text: string, href: string) =>
  msg(sc, `<strong>PS. ${esc(text)}</strong> <a href="${href}" style="color:${sc.text};font-weight:700;white-space:nowrap;">Hold my place</a>`);
/** "6.15–7.15pm", to match the banners. */
const dotted = (range: string) => range.replace(/:/g, ".");

/** Extra bits for one send: a question to reply to, and a one-line PS. */
export type HeadsUpNotes = { question?: { title: string; text: string }; ps?: string };

/** The pop-up version (lib/popup.ts): one set price, so no people-powered pricing. */
function renderPopupHeadsUp(g: SessionGroup, name?: string | null, notes: HeadsUpNotes = {}): { subject: string; html: string } {
  const first = g.sessions[0];
  const pop = popupOf(first)!;
  const venue = pop.venueShort || tidy(first.location_name);
  const area = tidy(g.title.split("·")[1]) || venue;
  const firstName = name && !name.includes("@") ? name.trim().split(" ")[0] : "there";
  const many = g.sessions.length > 1;
  const x = EXTRAS[g.key];
  const subject = `${venue} pop-ups are on: yoga${pop.outdoors ? " outside" : ""} in ${area} 🙌`;
  const html = page("olive", (sc) => `
    ${h1(sc, "It’s happening. 🙌")}
    ${hey(sc, esc(firstName))}
    ${msg(sc, `You asked for a Stretchy in ${esc(area)}. Good news: <strong>we’re back at ${esc(venue)}</strong>${many ? ` for ${g.sessions.length} Saturday mornings` : ""} this summer. Yoga${pop.outdoors ? " outside on the lawn" : ""}, then coffee and chats.`)}
    ${box(sc, `
      ${label(sc, many ? "Pick your date" : "The date")}
      ${g.sessions.map((s) => row(sc, `<a href="${APP_URL}/sessions/${s.id}" style="color:${sc.text};font-weight:700;">${esc(day(s.starts_at))}</a> · ${esc(dotted(timeRange(s)))}`)).join("")}
    `)}
    ${button(sc, `${APP_URL}/sessions?show=popups`, "Hold my place")}
    ${box(sc, `
      ${label(sc, "The details")}
      ${x ? row(sc, `<strong>What:</strong> ${esc(x.what)}`) : ""}
      ${row(sc, `<strong>Where:</strong> ${esc(tidy(first.location_name))}${first.location_address ? `, ${esc(tidy(first.location_address))}` : ""}${pop.outdoors ? " (outside)" : ""}`)}
      ${row(sc, `<strong>Price:</strong> ${esc(popupPriceWith(pop))}`)}
      ${first.max_attendees ? row(sc, `<strong>Places:</strong> ${first.max_attendees} max`) : ""}
      ${first.bring_title ? row(sc, `<strong>Bring:</strong> ${esc(tidy(first.bring_title).replace(/^Y/, "y"))}`) : ""}
      ${row(sc, `<strong>Cancelling:</strong> free up to ${freeCancelHours(first)} hours before`)}
      ${pop.outdoors ? row(sc, "<strong>Weather:</strong> we’ll make the call the night before. If we call it off, you don’t pay.") : ""}
    `)}
    ${notes.question ? box(sc, `${label(sc, "Quick question")}<p style="color:${sc.text};font-size:18px;font-weight:900;line-height:1.2;margin:0 0 8px;">${esc(notes.question.title)}</p>${row(sc, esc(notes.question.text))}`) : ""}
    ${notes.ps || x ? psLine(sc, notes.ps ?? x.ps, `${APP_URL}/sessions?show=popups`) : ""}
    <p style="color:${sc.text};font-size:15px;line-height:1.55;margin:0 0 18px;">See you there,<br>The Stretchy team</p>
    <p style="color:${sc.text};font-size:12px;line-height:1.5;margin:0 0 6px;">You’re getting this because you asked us to let you know about a Stretchy in ${esc(area)}. Rather not hear from us? Just reply and we’ll take you off the list.</p>
    <p style="font-size:12px;margin:0 0 6px;"><a href="${APP_URL}/terms#cancellation" style="color:${sc.text};">Cancellation policy ↗</a></p>
  `, { highlight: false, hero: heroOf(x) });
  return { subject, html: x ? lockColours(html) : html };
}

export function renderHeadsUp(g: SessionGroup, name?: string | null, notes?: HeadsUpNotes): { subject: string; html: string } {
  if (popupOf(g.sessions[0])) return renderPopupHeadsUp(g, name, notes);
  const first = g.sessions[0];
  const [where, when] = g.title.split("|").map((p) => p.trim());
  const plural = when ? `${when.toLowerCase()}s` : "sessions";
  const firstName = name && !name.includes("@") ? name.trim().split(" ")[0] : "there";
  const x = EXTRAS[g.key];
  const what = x?.what ?? tidy(first.description);
  const range = (s: SessionRow) => (x ? dotted(timeRange(s)) : timeRange(s));
  const socialVenue = tidy(first.social_stretch_venue);
  const socialNote = tidy(first.social_stretch_note);
  const social = x && socialVenue
    // "Water Boy St Heliers, 3 min walk (pay your own)"
    ? `${socialVenue}${socialNote ? `, ${socialNote.replace(/\s*·\s*(pay your own.*)$/i, " ($1)")}` : ""}`
    : [socialVenue, socialNote].filter(Boolean).join(" · ");
  const scheme = x?.scheme ?? SCHEMES.find(([k]) => plain(where).includes(k))?.[1] ?? "orange";
  const subject = `From ${day(first.starts_at)}: ${where} ${plural} are on 🙌`;
  const more = g.sessions.length - SHOW;

  const html = page(scheme, (sc) => `
    ${h1(sc, "It’s happening. 🙌")}
    ${hey(sc, esc(firstName))}
    ${msg(sc, `You asked us to let you know if this one went ahead. Good news: <strong>${esc(where)} ${esc(plural)}</strong> are on the schedule, starting <strong>${esc(startsPhrase(first.starts_at))}</strong>.`)}
    ${button(sc, `${APP_URL}/sessions/${first.id}`, "Hold my place")}
    ${box(sc, `
      ${label(sc, "The schedule")}
      ${g.sessions.slice(0, SHOW).map((s) => row(sc, `<strong>${esc(day(s.starts_at))}</strong> · ${esc(range(s))}`)).join("")}
      ${more > 0 ? row(sc, `<a href="${APP_URL}/sessions" style="color:${sc.text};font-weight:700;">+ ${more} more</a>`) : ""}
    `)}
    ${box(sc, `
      ${label(sc, "The details")}
      ${first.location_name ? row(sc, `<strong>Where:</strong> ${esc(tidy(first.location_name))}${first.location_address ? `, ${esc(tidy(first.location_address))}` : ""}`) : ""}
      ${what ? row(sc, `<strong>What:</strong> ${esc(what)}`) : ""}
      ${social ? row(sc, `<strong>Social Stretch after:</strong> ${esc(social)}`) : ""}
    `)}
    ${msg(sc, `Hold your place now and see <strong>people-powered pricing</strong> in action: the more who join, the better for everyone. So bring your mates!`)}
    ${notes?.ps || x ? psLine(sc, notes?.ps ?? x.ps, `${APP_URL}/sessions/${first.id}`) : ""}
    <p style="color:${sc.text};font-size:15px;line-height:1.55;margin:0 0 18px;">See you there,<br>The Stretchy team</p>
    <p style="color:${sc.text};font-size:12px;line-height:1.5;margin:0 0 6px;opacity:.8;">You’re getting this one-off email because you asked to hear if this session went ahead. Questions? Just reply.</p>
    <p style="font-size:12px;margin:0 0 6px;"><a href="${APP_URL}/#how-it-works" style="color:${sc.text};">How it works ↗</a> · <a href="${APP_URL}/terms#cancellation" style="color:${sc.text};">Cancellation policy ↗</a></p>
  `, { highlight: false, hero: heroOf(x) });
  return { subject, html: x ? lockColours(html) : html };
}

/** Sends one heads-up and logs it. Never throws. */
export async function sendHeadsUp(g: SessionGroup, to: string, name?: string | null, logType?: string, notes?: HeadsUpNotes, prefix = ""): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false;
  const { subject: plainSubject, html } = renderHeadsUp(g, name, notes);
  const subject = prefix + plainSubject;
  try {
    const { data, error } = await new Resend(process.env.RESEND_API_KEY).emails.send({ from: FROM, to, reply_to: REPLY_TO, subject, html });
    await logEmail({ recipient: to, emailType: logType ?? headsUpType(g.key), subject, resendId: data?.id ?? null, status: error ? "error" : "sent", error: error ? (error as { message?: string }).message ?? String(error) : null });
    return !error;
  } catch (e) {
    console.error("Heads-up email error:", e);
    return false;
  }
}
