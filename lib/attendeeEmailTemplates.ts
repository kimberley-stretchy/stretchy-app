// ─────────────────────────────────────────────────────────────────────────────
// The attendee emails (COPY_REFRESH_HANDOVER.md section 7). Same look as before
// — one brand colour per email, big headline, outlined boxes, pill buttons, the
// "highlight of your week" block and footer (all from lib/stretchy-email.ts) —
// with the website's new pieces inside: the day box with "How it goes", the live
// people dots, the reversed price block and the grey timing rows.
//
// Rules that hold for every email:
//   • "Hey {name}," → a warm intro → "See you there, The Stretchy team".
//   • Links at the bottom are only How it works ↗ and Cancellation policy ↗.
//   • No real dates or times for the 36 hr / 30 min moments.
//   • Every detail comes from the session; an empty value hides its row.
//   • Words follow STRETCHY_WORDS.md.
// Layout is table-based so mail clients render it reliably.
// ─────────────────────────────────────────────────────────────────────────────

import { page as basePage, h1, hey, msg, label, APP_URL, SCHEMES, type Scheme, type AttendeeEmailType, type AttendeeEmailPayload, type EmailFooter } from "@/lib/stretchy-email";
import { sessionTimes, subjectDate, formatDay, formatTime } from "@/lib/sessionTimes";
import { relativeDay } from "@/lib/relativeDay";
import { calculatePrice, maxPriceToPromise, priceRightNow, priceHasDropped } from "@/lib/pricing";
import { venueLine, meetLine, suburbOf } from "@/lib/sessionDisplay";
import { generalShareMessage } from "@/lib/shareMessage";
import { SHOUT_LIVE, shoutPath, claimPath, againPath } from "@/lib/shoutWords";
import { sessionShareMessage } from "@/lib/shareMessage";
import { popupOf, popupPrice, popupPriceWith, freeCancelHours, POPUP_WEATHER, popupNamesLine, longDay } from "@/lib/popup";
import { alwaysOn, AO_FREE, AO_ROOM, AO_ROOM_NOW } from "@/lib/alwaysOn";
import { placeCount, yourPlaces, youOrCrew, bringNote, moreToGoAhead, inAndRoom, untilPriceDrops } from "@/lib/places";

const MONO = "'JetBrains Mono',ui-monospace,Menlo,monospace";
const CHUBB = "'BN Chubb','Arial Black',Arial,sans-serif";
const money = (n: number) => `$${n.toFixed(2)}`;
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Every attendee email gets the standard footer (how was this email, why
// you're getting it, your data). renderAttendeeEmail sets it for the email
// being built; page() below adds it.
let currentFooter: EmailFooter | undefined;
const page: typeof basePage = (scheme, inner, opts = {}) => basePage(scheme, inner, { ...opts, footer: currentFooter });

const HELD = "you held a place at Stretchy.";
const SAVED = "you saved this session at Stretchy.";
function footerFor(type: AttendeeEmailType, p: AttendeeEmailPayload): EmailFooter {
  switch (type) {
    case "almost_there":
    case "session_cancelled":
      return { type, reason: p.isHolder === false ? SAVED : HELD };
    case "session_confirmed_open": return { type, reason: SAVED };
    case "hold_cancelled": return { type, reason: "you cancelled a place at Stretchy." };
    case "booking_card_failed": return { type, reason: "you tried to hold a place at Stretchy." };
    case "first_stretchy_followup": return { type, reason: "you came to Stretchy." };
    case "shout_sent":
      return { type, reason: "you shouted someone a place at Stretchy.", data: `We only use ${esc(p.shoutTo ?? "their")}${p.shoutTo ? "'s" : ""} email for their place. We never sell or share details.` };
    case "shout_received":
      return {
        type,
        reason: `${esc(p.shoutFrom ?? "A mate")} shouted you a place. We only use your email for this place.`,
        settings: { href: `mailto:hello@stretchyyoga.co.nz?subject=${encodeURIComponent("Don't email me again")}`, text: "Don't email me again" },
      };
    case "shout_claimed":
    case "shout_final":
    case "shout_released":
    case "shout_unclaimed_nudge":
    case "shout_refunded":
      return { type, reason: "you shouted someone a place at Stretchy." };
    case "shout_called_off":
      return p.shoutRole === "mate"
        ? { type, reason: `${esc(p.shoutFrom ?? "A mate")} shouted you a place at Stretchy.` }
        : { type, reason: "you shouted someone a place at Stretchy." };
    case "buddy_intro":
    case "buddy_solo":
      return { type, reason: "you switched on Buddy Me Up for this session.", data: "We delete your buddy match a week after the session. We never sell or share your details." };
    case "waitlist_joined":
    case "waitlist_place_open":
      return {
        type,
        reason: "you joined the waitlist for this session.",
        data: "We only use your email to let you know about this session.",
        settings: { href: leaveUrl(p), text: "Leave the waitlist" },
      };
    case "weather_moved":
      return { type, reason: p.shoutTo ? "you shouted someone a place at Stretchy." : HELD };
    default: return { type, reason: HELD };
  }
}

const leaveUrl = (p: AttendeeEmailPayload) => `${APP_URL}/waitlist/leave/${p.leaveToken ?? ""}`;

// ── Everything a template needs, worked out once from the payload ────────────
function context(p: AttendeeEmailPayload) {
  const n = placeCount(p.spots);
  // Pop-up · set price (lib/popup.ts): one price, no minimum, always goes ahead.
  // With min at 0 every price-drop sum below switches itself off.
  const pop = popupOf(p);
  const cancelHrs = freeCancelHours(p);
  const min = pop ? 0 : p.minAttendees ?? 0;
  const max = p.maxAttendees ?? 0;
  // attendeeCount is passed when the live count would be wrong at send time
  // (holds already marked charged or released).
  const held = p.attendeeCount ?? p.held ?? 0;
  const hasNumbers = p.costBase != null && p.revenueTarget != null && min > 0 && max > 0;
  const t = p.startsAt ? sessionTimes({ starts_at: p.startsAt, duration_mins: p.durationMins, state: p.sessionState }) : null;
  const before36 = t ? t.phase === "before36" : true;
  // Always going ahead (lib/alwaysOn.ts, until end of Feb 2027): it's going ahead whatever the numbers.
  const ao = !!pop || alwaysOn(p.startsAt);
  // Confirmed (36 hrs out, or HQ kept it alive), or always going ahead: it's going ahead, whatever the numbers.
  const goingAhead = p.sessionState === "confirmed" || p.sessionState === "locked" || ao;
  const opening = hasNumbers ? calculatePrice(p.costBase!, p.revenueTarget!, min) : null;
  const floor = hasNumbers ? calculatePrice(p.costBase!, p.revenueTarget!, max) : null;
  // The most this person can pay: at-minimum price before 36 hrs out, current after.
  const maxNow = hasNumbers ? maxPriceToPromise(p.costBase!, p.revenueTarget!, min, held, before36) : null;
  const id = p.sessionId ?? "";
  // The price right now (current headcount, floored at the minimum) — shown
  // next to the cap once more than the minimum are in.
  const rightNow = hasNumbers ? priceRightNow(p.costBase!, p.revenueTarget!, min, held) : null;
  // Has the price actually dropped below the at-minimum price? Only ever say
  // "the price dropped" / "keeps dropping" when this is true: a session can go
  // ahead under the minimum (always going ahead, or HQ kept it alive).
  const dropped = rightNow != null && opening != null && priceHasDropped(rightNow, opening);
  return {
    dropped,
    pop, cancelHrs, n, min, max, held, hasNumbers, t, before36, ao, goingAhead, opening, floor, maxNow, rightNow,
    sessionUrl: id ? `${APP_URL}/sessions/${id}` : `${APP_URL}/sessions`,
    manageUrl: id ? `${APP_URL}/hold/${id}` : `${APP_URL}/sessions`,
    shareUrl: id ? `${APP_URL}/hold/${id}?share=1` : `${APP_URL}/sessions`,
  };
}
type Ctx = ReturnType<typeof context>;

// ── Building blocks ──────────────────────────────────────────────────────────

/** "Hey {name}," + intro paragraphs + the team sign-off (not bold). */
function intro(sc: Scheme, p: AttendeeEmailPayload, paragraphs: string[]) {
  return `${hey(sc, esc(p.name))}
    ${paragraphs.map((t) => msg(sc, t)).join("")}
    <p style="color:${sc.text};font-size:15px;line-height:1.55;margin:0 0 22px;">See you there,<br>The Stretchy team</p>`;
}

type Row = { label: string; bold: string; second?: string | null };

/** Rows: mono label left; bold value + a quieter second line right. */
function rows(color: string, list: (Row | null | false | undefined)[], opts: { rule?: string; flat?: boolean } = {}) {
  const shown = list.filter(Boolean) as Row[];
  if (shown.length === 0) return "";
  const rule = opts.rule ?? color;
  // flat: the caller tints the whole block, so the second line isn't dimmed again.
  const secondOpacity = opts.flat ? 1 : 0.75;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
    ${shown.map((r) => `<tr>
      <td valign="top" width="88" style="padding:10px 10px 10px 0;border-top:2px solid ${rule};font-family:${MONO};font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;line-height:1.35;color:${color};">${r.label}</td>
      <td valign="top" style="padding:10px 0;border-top:2px solid ${rule};font-size:14px;line-height:1.4;color:${color};">
        <strong style="display:block;font-size:14px;color:${color};">${r.bold}</strong>
        ${r.second ? `<span style="display:block;font-size:13px;color:${color};opacity:${secondOpacity};">${r.second}</span>` : ""}
      </td>
    </tr>`).join("")}
  </table>`;
}

/**
 * The room, drawn live at send time: filled = held, shaded = still needed to go
 * ahead, outline = room to full, with a dashed line after the minimum.
 * (Outlook on Windows ignores rounded corners and shows squares — that's fine.)
 */
function peopleDots(color: string, held: number, min: number, max: number) {
  if (max <= 0) return "";
  const cells: string[] = [];
  for (let i = 0; i < max; i++) {
    const style = i < held
      ? `background:${color};border:1.5px solid ${color};`
      : i < min
      ? `background:${color};border:1.5px solid ${color};opacity:.45;`
      : `border:1.5px solid ${color};opacity:.35;`;
    cells.push(`<td align="center" style="padding:0;font-size:0;line-height:0;"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;${style}"></span></td>`);
    if (i === min - 1 && min < max) {
      cells.push(`<td align="center" width="6" style="padding:0;font-size:0;line-height:0;"><span style="display:inline-block;width:0;height:15px;border-left:2px dashed ${color};"></span></td>`);
    }
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse;margin:8px 0;"><tr>${cells.join("")}</tr></table>`;
}

/** Two short labels at either end of a line (mono, small). */
function ends(color: string, left: string, right: string, strongLeft = false) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>
    <td align="left" style="font-family:${MONO};font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:${color};${strongLeft ? "" : "opacity:.75;"}">${left}</td>
    <td align="right" style="font-family:${MONO};font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:${color};opacity:.75;white-space:nowrap;">${right}</td>
  </tr></table>`;
}

/**
 * The prices under the dots once past the minimum: the at-minimum price left,
 * "CURRENT $21.30" in the middle, the full-room price right. (Email can't
 * place it under the exact dot the way the website does, so it sits centred.)
 * Without a dropped price it's just the two ends.
 */
function endsWithCurrent(color: string, c: Ctx) {
  if (c.opening == null || c.floor == null) return "";
  const dropped = c.rightNow != null && c.held < c.max && priceHasDropped(c.rightNow, c.opening);
  if (!dropped) return ends(color, money(c.opening), money(c.floor));
  const cell = (align: string, text: string, strong = false) =>
    `<td align="${align}" style="font-family:${MONO};font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:${color};${strong ? "" : "opacity:.75;"}white-space:nowrap;">${text}</td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>
    ${cell("left", money(c.opening))}${cell("center", `Current ${money(c.rightNow!)}`, true)}${cell("right", money(c.floor))}
  </tr></table>`;
}

/** Outlined box (no price in it). */
function outlineBox(sc: Scheme, inner: string) {
  return `<div style="border:2px solid ${sc.text};border-radius:16px;padding:16px;margin:0 0 16px;">${inner}</div>`;
}

/**
 * Any box showing a price is REVERSED: filled with the email's text colour, with
 * its own text, lines and dots in the email's background colour.
 */
function priceBlock(sc: Scheme, o: { big: string; caption: string; leftLabel: string; c: Ctx; endPrices?: boolean }) {
  const fg = sc.bg;
  const { c } = o;
  return `<div style="background:${sc.text};border-radius:16px;padding:16px;margin:0 0 16px;">
    <p style="font-family:${MONO};font-size:38px;font-weight:800;line-height:1;color:${fg};margin:0;">${o.big}</p>
    <p style="font-size:13px;color:${fg};opacity:.8;margin:5px 0 12px;">${o.caption}</p>
    ${c.max > 0 ? ends(fg, o.leftLabel, `${c.max} max`, true) : ""}
    ${peopleDots(fg, c.held, c.min, c.max)}
    ${o.endPrices ? endsWithCurrent(fg, c) : ""}
  </div>`;
}

/**
 * The session-page timing rows, with no dates. The whole block is one 50% tint
 * — labels, both lines of text, every dividing line including the last, and the
 * two links below it — on every colour (black text and white text alike).
 */
const TINT = 0.5;
function greyRows(sc: Scheme, list: (Row | null | false | undefined)[]) {
  const html = rows(sc.text, list, { flat: true });
  return html ? `<div style="margin:0 0 16px;border-bottom:2px solid ${sc.text};opacity:${TINT};">${html}</div>` : "";
}

/** Filled main button: the email's text colour, with text in its background colour. */
function filledButton(sc: Scheme, href: string, text: string) {
  return `<a href="${href}" style="display:block;text-align:center;background:${sc.text};color:${sc.bg} !important;-webkit-text-fill-color:${sc.bg} !important;text-decoration:none;font-size:15px;font-weight:800;padding:15px 24px;border-radius:999px;margin:0 0 10px;"><span style="color:${sc.bg} !important;-webkit-text-fill-color:${sc.bg} !important;text-decoration:none;">${text}</span></a>`;
}
/**
 * "Manage my booking" / "Manage my shout". Black-text emails: white button,
 * black words. White-text emails (purple, green, hot blue): reversed, a white
 * outline round the email's own colour, white words (Kimberley, 2 Dec 2026).
 */
function whiteButton(sc: Scheme, href: string, text: string, bottom = 16) {
  const rev = sc.text.toUpperCase() === "#FFFFFF";
  const bg = rev ? sc.bg : "#FFFFFF";
  const ink = rev ? "#FFFFFF" : "#000000";
  return `<a href="${href}" style="display:block;text-align:center;background:${bg};border:2px solid ${ink};color:${ink} !important;-webkit-text-fill-color:${ink} !important;text-decoration:none;font-size:15px;font-weight:800;padding:13px 24px;border-radius:999px;margin:0 0 ${bottom}px;"><span style="color:${ink} !important;-webkit-text-fill-color:${ink} !important;text-decoration:none;">${text}</span></a>`;
}
function outlineButton(sc: Scheme, href: string, text: string, bottom = 16) {
  return `<a href="${href}" style="display:block;text-align:center;background:transparent;border:2px solid ${sc.text};color:${sc.text} !important;-webkit-text-fill-color:${sc.text} !important;text-decoration:none;font-size:15px;font-weight:800;padding:13px 24px;border-radius:999px;margin:0 0 ${bottom}px;"><span style="color:${sc.text} !important;-webkit-text-fill-color:${sc.text} !important;text-decoration:none;">${text}</span></a>`;
}

/**
 * Shout a mate goes live later (SOCIAL_BOOKING_BRIEF.md 4; the switch is in
 * lib/shoutWords.ts). Until then its button stays out of real emails so nobody
 * taps through to nothing. Test sends set EMAIL_PREVIEW_ALL_ACTIONS=1.
 */
export { SHOUT_LIVE };
export const BUDDY_LIVE = true;
const previewAll = () => process.env.EMAIL_PREVIEW_ALL_ACTIONS === "1";

/** Small pill buttons in one row (filled: text colour, with background-colour text). */
function pillRow(sc: Scheme, items: { href: string; text: string }[], margin?: string) {
  const w = `${Math.floor(100 / items.length)}%`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"${margin ? ` style="margin:${margin};"` : ""}><tr>${items.map((b) =>
    `<td width="${w}" style="padding:0 4px;"><a href="${b.href}" style="display:block;text-align:center;background:${sc.text};color:${sc.bg} !important;-webkit-text-fill-color:${sc.bg} !important;text-decoration:none;font-size:13px;font-weight:800;padding:11px 6px;border-radius:999px;"><span style="color:${sc.bg} !important;-webkit-text-fill-color:${sc.bg} !important;">${b.text}</span></a></td>`
  ).join("")}</tr></table>`;
}

/**
 * "Who's coming with you?": one row of round icon buttons to share this
 * session straight from the email (Kimberley, 2 Dec 2026: icons only, no
 * written-out link). WhatsApp · Text · Email · Facebook open with the message
 * and link filled in. Emails can't copy to the clipboard, and Instagram and
 * TikTok have no share links, so Instagram · TikTok · Copy link open their
 * booking page with the share panel open (?share=1), one tap from copied.
 * Then Shout a mate · Buddy Me Up. Hidden for people who turned share prompts off.
 *
 * Icons are PNGs (Gmail and Outlook strip SVG), one per email colour:
 * {icon}-{scheme}.png. Masters live in public/images/email/share; emails load
 * copies from the public Supabase bucket newsletter-images/email-icons/, the
 * same place newsletter photos load from (some mail apps wouldn't fetch
 * several images in a row from our own site, 2 Dec 2026). Re-upload there if
 * the masters change. Brand logos from Simple Icons
 * (CC0); Email, Text and the chain link drawn to match our site's ShareRow.
 */
const ICON_BASE = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://ophjxqxahrppjzbjerjx.supabase.co"}/storage/v1/object/public/newsletter-images/email-icons`;

function shareIcons(sc: Scheme, items: { href: string; icon: string; alt: string }[]) {
  // Reversed box: circles in the email's colour, icons in its text colour.
  const ink = sc.text.toUpperCase() === "#FFFFFF" ? "white" : "ink";
  const w = `${Math.floor(100 / items.length)}%`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0;"><tr>${items.map((it) =>
    `<td width="${w}" align="center" style="padding:0 2px;"><table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto;"><tr><td width="40" height="40" align="center" valign="middle" style="width:40px;height:40px;background:${sc.bg};border-radius:999px;text-align:center;vertical-align:middle;"><a href="${it.href}" title="${it.alt}" style="display:block;text-decoration:none;"><img src="${ICON_BASE}/${it.icon}-${ink}.png" width="22" height="22" alt="${it.alt}" style="display:block;margin:0 auto;border:0;width:22px;height:22px;" /></a></td></tr></table></td>`
  ).join("")}</tr></table>`;
}

/** The reversed-out share box: black (the email's text colour), words in the email's colour. */
function shareBox(sc: Scheme, title: string, icons: { href: string; icon: string; alt: string }[], extra = "") {
  return `<div style="background:${sc.text};border-radius:16px;padding:16px 12px 18px;margin:0 0 12px;"><p style="margin:0 4px 14px;font-family:${CHUBB};font-weight:900;font-size:20px;line-height:1.05;text-transform:uppercase;color:${sc.bg};">${title}</p>${shareIcons(sc, icons)}${extra}</div>`;
}

function whoCard(sc: Scheme, p: AttendeeEmailPayload, c: Ctx, opts: { extras?: boolean } = {}) {
  if (p.sharePromptsOff) return "";
  const base = c.manageUrl;
  const join = base.includes("?") ? "&" : "?";
  const link = c.sessionUrl;
  const share = p.startsAt ? sessionShareMessage({ starts_at: p.startsAt, location_name: p.venue, popup: p.popup }, link) : null;
  const text = share ? share.body : `Keen to join me at Stretchy? ${link}`;
  const copyPage = `${base}${join}share=1`;
  const icons = [
    { href: `https://wa.me/?text=${encodeURIComponent(text)}`, icon: "whatsapp", alt: "WhatsApp" },
    { href: `sms:?&body=${encodeURIComponent(text)}`, icon: "text", alt: "Text" },
    { href: `mailto:?subject=${encodeURIComponent(share?.subject ?? "Keen to join me at Stretchy?")}&body=${encodeURIComponent(text)}`, icon: "email", alt: "Email" },
    { href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`, icon: "facebook", alt: "Facebook" },
    { href: copyPage, icon: "instagram", alt: "Instagram" },
    { href: copyPage, icon: "tiktok", alt: "TikTok" },
    { href: copyPage, icon: "link", alt: "Copy link" },
  ];
  const items = [
    (SHOUT_LIVE || previewAll()) && { href: p.sessionId ? `${APP_URL}${shoutPath(p.sessionId)}` : `${APP_URL}/sessions`, text: "Shout a mate 🎁" },
    (BUDDY_LIVE || previewAll()) && { href: `${base}${join}buddy=1`, text: "Buddy Me Up 👋" },
  ].filter(Boolean) as { href: string; text: string }[];
  // Reversed out so it stands out: black box (the email's text colour), words
  // in the email's colour. Shout a mate · Buddy Me Up sit underneath, outside it.
  const box = shareBox(sc, "Share this Stretchy session:", icons);
  return `${box}${items.length && opts.extras !== false ? pillRow(sc, items, "0 0 12px") : ""}`;
}

/** The only links at the bottom of every email. */
function links(sc: Scheme, c?: Ctx) {
  const a = (href: string, text: string) =>
    `<a href="${href}" target="_blank" rel="noopener noreferrer" style="color:${sc.text};font-weight:700;text-decoration:underline;">${text} ↗</a>`;
  // Same tint as the timing rows above them.
  return `<p style="font-size:13px;color:${sc.text};margin:6px 0 4px;opacity:${TINT};">${c?.pop ? "" : `${a(`${APP_URL}/#how-it-works`, "How it works")} &nbsp;&nbsp; `}${a(`${APP_URL}/terms#cancellation`, "Cancellation policy")}</p>`;
}

/** Outlined card (social booking emails). */
function card(sc: Scheme, inner: string) {
  return `<div style="border:2px solid ${sc.text};border-radius:16px;padding:18px;margin:0 0 16px;background:transparent;">${inner}</div>`;
}
/** Small mono label at the top of a card. */
function cardLabel(sc: Scheme, text: string) {
  return `<p style="font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:${sc.text};margin:0 0 8px;">${text}</p>`;
}
/** Big display line (BN Chubb). */
function display(sc: Scheme, text: string, size: number, margin: string, upper = false) {
  return `<p style="margin:${margin};font-family:${CHUBB};font-weight:900;font-size:${size}px;line-height:1;${upper ? "text-transform:uppercase;" : ""}color:${sc.text};">${text}</p>`;
}
/** A quote in a card: "Ask me about my sourdough disaster." */
function quote(sc: Scheme, text: string, by?: string) {
  return `<p style="margin:0;font-size:17px;line-height:1.4;color:${sc.text};font-style:italic;">"${esc(text)}"${by ? ` <span style="font-style:normal;font-size:13px;">— ${esc(by)}</span>` : ""}</p>`;
}
function signOff(sc: Scheme, words = "See you there") {
  return `<p style="color:${sc.text};font-size:15px;line-height:1.55;margin:16px 0 22px;">${words},<br>The Stretchy team</p>`;
}

/**
 * The day, in one outlined box: date | time, venue | suburb, then "How it goes".
 * Used only in emails 1, 1b, 1c, 4, 6, 6b and 9.
 */
function dayBox(sc: Scheme, p: AttendeeEmailPayload, c: Ctx, extra?: { row: Row; dots?: boolean }) {
  const t = c.t;
  const venue = venueLine({ location_name: p.venue, location_address: p.locationAddress, title: p.sessionTitle });
  const bringTitle = (p.bringTitle ?? "").trim();
  const hasBring = !!bringTitle || !!(p.bringNote ?? "").trim();
  const bringSecond = hasBring ? bringNote(p.bringNote, c.n) : null;
  const where = [p.locationAddress, p.directions].map((v) => (v ?? "").trim()).filter(Boolean).join(". ").replace(/\.\./g, ".");
  const meet = meetLine(p.teacherName, p.gemName);
  const classTitle = [p.styleLine ?? p.teacherStyle, p.level].filter(Boolean).join(", ");
  const social = (p.socialStretchVenue ?? "").split("·")[0].trim();

  const list: (Row | null | false | undefined)[] = [
    hasBring && { label: "Bring with you", bold: esc(bringTitle || "For the day"), second: bringSecond ? esc(bringSecond) : null },
    t && (p.venue || where) && { label: t.parkTime, bold: `Arrive at ${esc(p.venue ?? "the venue")}`, second: where ? esc(where) : null },
    t && meet && { label: t.arriveTime, bold: "Say kia ora", second: `${esc(meet)} Say hello to someone new.` },
    t && classTitle && { label: t.startTime, bold: esc(classTitle), second: `${p.durationMins || 60} minutes. Go at your own pace.` },
    t && social && { label: t.endTime, bold: `Social Stretch at ${esc(social)}`, second: c.pop?.drink ? `Your ${esc(c.pop.drink)} is included in your ticket. Plus chats.` : "Coffee and chats. Pay your own way." },
    extra?.row,
  ];

  return outlineBox(sc, `
    <p style="font-size:15px;font-weight:800;color:${sc.text};margin:0;">${t ? t.dayAndRange : esc(p.date)}</p>
    ${venue ? `<p style="font-size:13px;color:${sc.text};opacity:.75;margin:2px 0 12px;">${esc(venue)}</p>` : `<div style="height:12px;"></div>`}
    ${label(sc, "How it goes")}
    ${rows(sc.text, list)}
    ${extra?.dots ? peopleDots(sc.text, c.held, c.min, c.max) : ""}
    ${extra?.dots && c.rightNow != null && c.opening != null && priceHasDropped(c.rightNow, c.opening) ? endsWithCurrent(sc.text, c) : ""}
  `);
}

// How the room's doing, in the session page's words:
//   going ahead, under the minimum → "Going ahead ✓ · 2 more people, then the price drops"
//   going ahead                    → "Going ahead ✓ · 17 in · still room to join"
//   before 36 hrs out              → "10 more to go ahead" / "17 in · still room to join"
function roomNow(c: Ctx): string {
  // Always going ahead: people never knew it might not, so no "Going ahead ✓" in emails.
  if (c.ao) return (c.min > 0 ? untilPriceDrops(c.held, c.min) : null) ?? inAndRoom(c.held);
  if (c.goingAhead) {
    const drops = c.min > 0 ? untilPriceDrops(c.held, c.min) : null;
    return drops ? `Going ahead ✓ · ${drops}` : `Going ahead ✓ · ${inAndRoom(c.held)}`;
  }
  return c.before36 ? moreToGoAhead(c.held, c.min) ?? inAndRoom(c.held) : inAndRoom(c.held);
}

// The "price now" row + the grey timing rows, in the session page's words.
function priceNowRow(c: Ctx): Row | null {
  if (c.maxNow == null) return null;
  const totalCents = Math.round(c.maxNow * 100) * c.n;
  const room = roomNow(c);
  const drop = c.floor != null && c.held < c.max ? ` Drops to ${money(c.floor)}${c.n > 1 ? " each" : ""} if all ${c.max} fill.` : "";
  if (c.rightNow != null && priceHasDropped(c.rightNow, c.maxNow)) {
    return c.n === 1
      ? { label: "Price now", bold: `${money(c.maxNow)} max per person`, second: `Current ${money(c.rightNow)}. ${room}.${drop}` }
      : { label: "Price now", bold: `${money(totalCents / 100)} max for your ${c.n} places`, second: `${money(c.maxNow)} max per person, current ${money(c.rightNow)} each. ${room}.${drop}` };
  }
  return c.n === 1
    ? { label: "Price now", bold: `${money(c.maxNow)} max per person`, second: `${room}.${drop}` }
    : { label: "Price now", bold: `${money(totalCents / 100)} max for your ${c.n} places`, second: `${money(c.maxNow)} max per person. ${room}.${drop}` };
}
// Always going ahead (lib/alwaysOn.ts) swaps in its own words; the usual words stay for after.
const ROW_FREE = (c: Ctx): Row => ({ label: "Up to 36 hrs out", bold: "Free to cancel", second: c.ao ? AO_FREE : `If we get ${c.min} people, we’re on. Not enough people? You pay nothing.` });
const ROW_ROOM = (c: Ctx): Row => ({ label: "36 hrs → 30 mins out", bold: "Still room to join", second: c.ao || (c.goingAhead && !c.dropped) ? AO_ROOM : "More people can join and the price keeps dropping. No free cancelling from here." });
const ROW_FINAL = (c: Ctx, tail = ""): Row => ({ label: "30 mins out", bold: "Final price charged", second: `${c.opening != null ? `Never more than ${money(c.before36 ? c.opening : c.maxNow ?? c.opening)}.` : "Never more than the max price shown."}${tail}` });
const ROW_ROOM_NOW = (c: Ctx): Row => ({ label: "36 hrs → 30 mins out", bold: "Still room to join, right now", second: c.ao || !c.dropped ? AO_ROOM_NOW : "Join now and you’re in straight away. The price keeps dropping." });
const ROW_FINAL_LATE = (c: Ctx): Row => ({ label: "30 mins out", bold: "Final price charged", second: `Joining closes.${c.maxNow != null ? ` Never more than ${money(c.maxNow)}.` : ""}` });
// Option C: nothing is held when you book; the hold goes on at 36 hrs out.
const PENDING = " Nothing is held on your card until it’s going ahead.";

// ── The emails ───────────────────────────────────────────────────────────────

// 1 / 1b / 1c — Place held (and "You're in" for someone joining inside 36 hrs)
function placeHeld(p: AttendeeEmailPayload, c: Ctx) {
  if (c.pop) return popupHeld(p, c);
  if (c.ao && c.before36) return placeHeldAO(p, c);
  const late = !c.before36;
  const places = yourPlaces(c.n);
  const headline = late ? "You’re in. 🙌" : c.n === 1 ? "Your place is held. 🙌" : `Your ${c.n} places are held. 🙌`;
  const subject = subjectDate(p.startsAt) + (late ? `You’re in — ${p.sessionTitle}` : c.n === 1 ? `Your place is held — ${p.sessionTitle}` : `Your ${c.n} places are held — ${p.sessionTitle}`);
  const html = page("blue", (sc) => `
    ${h1(sc, headline)}
    ${intro(sc, p, late
      ? [`<strong>We look forward to seeing ${youOrCrew(c.n)} at Stretchy.</strong> ${c.ao ? "Thanks for holding your place. You’re in straight away." : "This one’s already going ahead, so you’re in straight away."}`]
      : [
          c.ao
            ? `<strong>We look forward to seeing ${youOrCrew(c.n)} at Stretchy.</strong> <strong>It’s going ahead</strong>, so ${places} ${c.n === 1 ? "is" : "are"} held. Nothing’s charged yet, and it’s free to cancel up to 36 hours out.`
            : c.min > 0 && c.held >= c.min
            ? `<strong>We look forward to seeing ${youOrCrew(c.n)} at Stretchy.</strong> We’ve hit the minimum of ${c.min} people, so it’s on track to go ahead. ${places.charAt(0).toUpperCase() + places.slice(1)} ${c.n === 1 ? "is" : "are"} held and <strong>we’ll confirm 36 hours out</strong>. Nothing’s charged yet.`
            : `<strong>We look forward to seeing ${youOrCrew(c.n)} at Stretchy.</strong> We haven’t hit the minimum number of people yet, so ${places} ${c.n === 1 ? "is" : "are"} held and <strong>we’ll confirm 36 hours out</strong>. Nothing’s charged yet.`,
        ])}
    ${dayBox(sc, p, c, priceNowRow(c) ? { row: priceNowRow(c)!, dots: true } : undefined)}
    ${whoCard(sc, p, c)}
    ${whiteButton(sc, c.manageUrl, "Manage my booking")}
    ${greyRows(sc, late
      ? [c.ao ? { label: "Up to 36 hrs out", bold: "Free cancelling has closed", second: null } : { label: "Up to 36 hrs out", bold: "Going ahead ✓", second: "Free cancelling has closed." }, ROW_ROOM_NOW(c), ROW_FINAL_LATE(c)]
      : [ROW_FREE(c), ROW_ROOM(c), ROW_FINAL(c, c.ao ? " Nothing is held on your card until 36 hours out." : PENDING)])}
    ${links(sc, c)}
  `);
  return { subject, html };
}

// 1 (always going ahead, lib/alwaysOn.ts) — Thanks for holding your place.
// People don't know a session could ever not go ahead, so no "going ahead"
// talk: thanks, the day's details, rally the mates, the timings. (Kimberley, 2 Dec 2026)
function placeHeldAO(p: AttendeeEmailPayload, c: Ctx) {
  const thanks = c.n === 1 ? "Thanks for holding your place. 🙌" : `Thanks for holding your ${c.n} places. 🙌`;
  const subject = subjectDate(p.startsAt) + (c.n === 1 ? `Your place is held — ${p.sessionTitle}` : `Your ${c.n} places are held — ${p.sessionTitle}`);
  const html = page("blue", (sc) => `
    ${h1(sc, thanks)}
    ${intro(sc, p, [
      `<strong>We can’t wait to move with ${youOrCrew(c.n)}.</strong>`,
      "Once we’ve hit our session numbers, the price starts to split between everyone. So rally the mates: Stretchy is better together. Nothing’s charged yet, and it’s free to cancel up to 36 hours out.",
    ])}
    ${dayBox(sc, p, c, priceNowRow(c) ? { row: priceNowRow(c)!, dots: true } : undefined)}
    ${whoCard(sc, p, c)}
    ${whiteButton(sc, c.manageUrl, "Manage my booking")}
    ${greyRows(sc, [ROW_FREE(c), ROW_ROOM(c), ROW_FINAL(c, " Nothing is held on your card until 36 hours out.")])}
    ${links(sc, c)}
  `);
  return { subject, html };
}

// 4 (always going ahead) — 36 hrs out: thanks again, today's numbers, the
// details, share it far and wide. No "it's going ahead", no party emoji.
function thirtySixAO(p: AttendeeEmailPayload, c: Ctx) {
  const so = c.held > 1 ? `<strong>${c.held} of us are moving together so far${c.dropped && !p.isComp ? `, so the price has dropped to ${money(c.rightNow!)} each` : ""}.</strong> ` : "";
  // Places with nothing to pay skip the price talk.
  const full = c.max > 0 && c.held >= c.max;
  const price = full ? (p.isComp ? "It’s a full room." : "It’s a full room, so that’s the best price there is.")
    : p.isComp ? "There’s still room, so share it far and wide, because Stretchy is better together."
    : c.dropped ? "There’s still room, and it keeps dropping as more people join. So share it far and wide, because Stretchy is better together."
    : c.min > 0 && c.held >= c.min ? "We’ve hit our session numbers, so the price drops for everyone with the next person to join. So share it far and wide, because Stretchy is better together."
    : "We haven’t hit our session numbers yet, so the price hasn’t dropped. Once we do, it begins to split between everyone. So share it far and wide, because Stretchy is better together.";
  const html = page("olive", (sc) => `
    ${h1(sc, c.n === 1 ? "Thanks for holding your place." : `Thanks for holding your ${c.n} places.`)}
    ${intro(sc, p, [
      `${so}${price}${p.isComp ? ` ${nothingToPay(p)}` : ""}`,
      "Here’s everything you need for the day.",
    ])}
    ${dayBox(sc, p, c, !p.isComp && priceNowRow(c) ? { row: priceNowRow(c)!, dots: true } : { row: { label: "The room", bold: `${roomNow(c)}`, second: null }, dots: c.max > 0 })}
    ${whoCard(sc, p, c)}
    ${whiteButton(sc, c.manageUrl, "Manage my booking")}
    ${p.isComp ? "" : greyRows(sc, [
      { label: "From now", bold: "No free cancelling from here", second: c.dropped ? "More people can still join, right up to 30 minutes before." : "More people can still join. Once we’ve covered our session costs, the price drops for everyone." },
      { label: "30 mins out", bold: "Final price charged", second: c.maxNow != null ? `Joining closes. Never more than ${money(c.maxNow)}.` : "Joining closes. Never more than the max price shown." },
    ])}
    ${links(sc, c)}
  `);
  return { subject: `${subjectDate(p.startsAt)}See you soon — ${p.sessionTitle}`, html };
}

// 2 — So close (people holding) · 3 — Could it be you? (people who tapped ♡)
function soClose(p: AttendeeEmailPayload, c: Ctx) {
  const needed = Math.max(p.needed ?? (c.min - c.held), 1);
  const people = `${needed} more ${needed === 1 ? "person" : "people"}`;
  const subject = `${needed} more and ${p.sessionTitle} is on 👀`;
  const price = c.maxNow != null
    ? (sc: Scheme) => priceBlock(sc, { big: money(c.maxNow!), caption: "max per person · incl. GST", leftLabel: `${needed} more to go ahead`, c, endPrices: true })
    : () => "";
  if (p.isHolder) {
    const html = page("purple", (sc) => `
      ${h1(sc, "So close. 👀")}
      ${intro(sc, p, [`We need <strong>${people}</strong> before <strong>36 hours out</strong> for this one to go ahead. Know someone who’d love it? Now’s the time to send it their way.${p.isComp ? ` ${nothingToPay(p)}` : ""}`])}
      ${price(sc)}
      ${whoCard(sc, p, c)}
      ${whiteButton(sc, c.manageUrl, "Manage my booking")}
      ${p.isComp ? "" : greyRows(sc, [ROW_FREE(c), ROW_FINAL(c)])}
      ${links(sc, c)}
    `);
    return { subject, html };
  }
  const html = page("purple", (sc) => `
    ${h1(sc, "Could it be you? 👀")}
    ${intro(sc, p, [`We need <strong>${people}</strong> before <strong>36 hours out</strong> for ${esc(p.sessionTitle)} to go ahead. Fancy it? We’d love to see you there.`])}
    ${price(sc)}
    ${filledButton(sc, c.sessionUrl, "Hold my place")}
    <div style="height:6px;"></div>
    ${greyRows(sc, [ROW_FREE(c), ROW_ROOM(c), ROW_FINAL(c)])}
    ${links(sc, c)}
  `);
  return { subject, html };
}

// 4 — It's going ahead (36 hrs out, to people holding)
function goingAhead(p: AttendeeEmailPayload, c: Ctx) {
  if (c.pop) return popupSoon(p, c);
  if (c.ao) return thirtySixAO(p, c);
  const places = c.n === 1 ? "your place is" : `your ${c.n} places are`;
  const hitMin = c.min > 0 && c.held >= c.min;
  const html = page("olive", (sc) => `
    ${h1(sc, "It’s going ahead. 🎉")}
    ${intro(sc, p, [`${hitMin ? `We hit ${c.min}, so it’s` : "It’s"} going ahead and ${places} confirmed.${p.isComp ? ` ${nothingToPay(p)}` : ""} Here’s all the deets for the day.`])}
    ${dayBox(sc, p, c)}
    ${whiteButton(sc, c.manageUrl, "Manage my booking")}
    ${!p.isComp && c.maxNow != null ? priceBlock(sc, { big: money(c.maxNow), caption: "max per person · incl. GST", leftLabel: inAndRoom(c.held), c, endPrices: true }) : ""}
    ${p.isComp ? "" : greyRows(sc, [ROW_ROOM(c), { label: "30 mins out", bold: "Final price charged", second: c.maxNow != null ? `Never more than ${money(c.maxNow)}.` : null }])}
    ${whoCard(sc, p, c)}
    ${links(sc, c)}
  `);
  return { subject: `${subjectDate(p.startsAt)}It’s going ahead 🎉 ${p.sessionTitle}`, html };
}

// 5 — Still room (after 36 hrs, to people who tapped ♡)
function stillRoom(p: AttendeeEmailPayload, c: Ctx) {
  if (c.pop) return popupStillRoom(p, c);
  const hitMin = c.min > 0 && c.held >= c.min;
  const mark = c.dropped ? "📉" : "👋";
  const html = page("orange", (sc) => `
    ${h1(sc, c.ao ? `There’s still room. ${mark}` : `It’s going ahead, and there’s still room. ${mark}`)}
    ${intro(sc, p, [`${c.ao ? `There’s still room at ${esc(p.sessionTitle)},` : `${esc(p.sessionTitle)} ${hitMin ? `hit ${c.min}, so it’s` : "is"} going ahead. There’s still room,`} and you can join up to <strong>30 minutes before</strong>. Come move with us.`])}
    ${c.maxNow != null ? priceBlock(sc, { big: money(c.maxNow), caption: "max per person · incl. GST", leftLabel: inAndRoom(c.held), c, endPrices: true }) : ""}
    ${filledButton(sc, c.sessionUrl, "Hold my place")}
    <div style="height:6px;"></div>
    ${greyRows(sc, [ROW_ROOM_NOW(c), ROW_FINAL_LATE(c)])}
    ${links(sc, c)}
  `);
  return { subject: c.ao ? `${subjectDate(p.startsAt)}Still room — ${p.sessionTitle}` : `${subjectDate(p.startsAt)}It’s going ahead — ${p.sessionTitle}. Still room 🎉`, html };
}

// 6 / 6b — Your final price (30 mins out)
function finalPrice(p: AttendeeEmailPayload, c: Ctx) {
  if (c.pop) return popupCharged(p, c);
  // The exact amount charged comes from the lock-in job; the fallback is the
  // same sum it does (final price at the headcount, never under the minimum).
  const eachCents = p.unitPriceCents ?? (c.hasNumbers ? Math.round(calculatePrice(p.costBase!, p.revenueTarget!, Math.max(c.held, c.min)) * 100) : null);
  const each = eachCents != null ? money(eachCents / 100) : (p.price ?? "");
  const total = eachCents != null ? money((eachCents * c.n) / 100) : (p.totalPrice ?? each);
  const dayWord = c.t?.dayWord ?? "today";
  const crew = c.n === 1 ? "" : " and your crew";
  // Compare what was actually charged with the most they could have paid. Never
  // say it dropped unless it did.
  const maxCents = c.opening != null ? Math.round(c.opening * 100) : null;
  const known = !p.isComp && eachCents != null && maxCents != null;
  const didDrop = known && eachCents! < maxCents!;
  const stayed = known && !didDrop;
  const room = c.held > 1 ? ` ${c.held} of us are moving together ${dayWord}${didDrop ? ", so the price dropped for everyone" : ""}.` : "";
  const subject = p.isComp
    ? `See you shortly — ${p.sessionTitle}`
    : c.n === 1 ? `Your final price: ${each} — ${p.sessionTitle}` : `Your final price: ${total} for ${c.n} — ${p.sessionTitle}`;
  const html = page("orange", (sc) => `
    ${h1(sc, p.isComp ? "See you shortly. 🕺" : "Your final price. 🕺")}
    ${intro(sc, p, [
      `<strong>See you${crew} shortly!${room}${p.isComp ? ` ${nothingToPay(p)}` : ""}${stayed ? "" : " Here’s everything you need for today."}</strong>`,
      ...(stayed ? ["We didn’t quite hit the numbers for the price to drop this time, so your final price is the max price shown, and not a cent more. Here’s everything you need for today."] : []),
    ])}
    ${priceBlock(sc, {
      big: p.isComp ? (p.shoutFrom ? "Paid for" : "On us") : (c.n === 1 ? each : total),
      caption: p.isComp ? "nothing to pay" : c.n === 1 ? "charged now · incl. GST" : `charged now for ${c.n} places · ${each} each · incl. GST`,
      leftLabel: `${c.held} in`,
      c,
    })}
    ${shoutLinesBox(sc, p)}
    ${dayBox(sc, p, c)}
    ${whiteButton(sc, c.manageUrl, "Manage my booking")}
    ${links(sc, c)}
  `);
  return { subject, html };
}

/** "Your place is on us" / "Sam shouted you this one" — for places with nothing to pay. */
function nothingToPay(p: AttendeeEmailPayload) {
  return p.shoutFrom ? `${esc(p.shoutFrom)} shouted you this one, so there’s nothing to pay.` : "Your place is on us, so there’s nothing to pay.";
}

/** The giver's shouts, settled 30 mins out. */
function shoutLinesBox(sc: Scheme, p: AttendeeEmailPayload) {
  if (!p.shoutLines?.length) return "";
  return card(sc, p.shoutLines.map((l) => `<p style="margin:0 0 6px;font-size:14px;line-height:1.5;color:${sc.text};">🎁 ${esc(l)}</p>`).join(""));
}

// 7 — Not this time (36 hrs out, called off)
function notThisTime(p: AttendeeEmailPayload, c: Ctx) {
  const why = p.calledOffByHQ
    ? `Sorry, we’ve had to call ${esc(p.sessionTitle)} off.`
    : `${esc(p.sessionTitle)} didn’t reach ${c.min > 0 ? `${c.min} people` : "its minimum"}, so it’s not going ahead this time.`;
  const html = page("cream", (sc) => `
    ${h1(sc, "Not this time. 💛")}
    ${intro(sc, p, [
      `${why} <strong>You pay nothing.</strong> If your bank shows a pending amount, it’ll drop off in a few days.`,
      "We’d love to see you at the next one.",
    ])}
    ${c.max > 0 && !p.calledOffByHQ ? outlineBox(sc, `${ends(sc.text, `${c.held} of ${c.min} · not this time`, `${c.max} max`, true)}${peopleDots(sc.text, c.held, c.min, c.max)}`) : ""}
    ${filledButton(sc, `${APP_URL}/sessions`, "See what’s next")}
    ${links(sc, c)}
  `, { highlight: false });
  return { subject: `Not this time — ${p.sessionTitle}`, html };
}

// 8 — Hold cancelled (by the person), or some places cancelled
function holdCancelled(p: AttendeeEmailPayload) {
  const remaining = p.remainingSpots ?? 0;
  const partial = remaining > 0;
  const cancelled = p.cancelledSpots ?? 1;
  const html = page("cream", (sc) => `
    ${h1(sc, partial ? "Booking updated. 👋" : "Hold cancelled. 👋")}
    ${intro(sc, p, [partial
      ? `Done. ${cancelled === 1 ? "1 place" : `${cancelled} places`} cancelled and nothing charged. You still have ${remaining === 1 ? "1 place" : `${remaining} places`} held for ${esc(p.sessionTitle)}.`
      : "Done. Nothing charged, and your place has gone back to the group. If your bank shows a pending amount, it’ll drop off in a few days. Hope to see you at another Stretchy soon."])}
    ${partial && p.sessionId ? filledButton(sc, `${APP_URL}/hold/${p.sessionId}`, "Manage my booking") : filledButton(sc, `${APP_URL}/sessions`, "Browse sessions")}
    ${links(sc)}
  `, { highlight: false });
  return { subject: partial ? `Booking updated — ${p.sessionTitle}` : `Hold cancelled — ${p.sessionTitle}`, html };
}

// 9 — A place on us (HQ comp)
function placeOnUs(p: AttendeeEmailPayload, c: Ctx) {
  const loginUrl = `${APP_URL}/login${p.sessionId ? `?next=/hold/${p.sessionId}` : ""}`;
  const need = c.min > 0 ? moreToGoAhead(c.held, c.min) : null;
  const places = c.n === 1 ? "a place" : `${c.n} places`;
  const saved = p.shoutFrom ? `${esc(p.shoutFrom)} has shouted you ${places}. It’s all paid for.` : p.giftFrom ? `${esc(p.giftFrom)} has shouted you ${places}, on Stretchy.` : `Stretchy HQ has saved you ${places}, on us.`;
  const html = page("purple", (sc) => `
    ${h1(sc, p.shoutFrom ? "You’re in. 🎁" : c.n === 1 ? "A place on us. 💛" : `${c.n} places on us. 💛`)}
    ${intro(sc, p, [c.goingAhead
      ? `${saved} Nothing to pay. ${c.ao ? "You’re all set" : "<strong>It’s going ahead</strong>, so you’re all set"}. Here’s all the deets for the day.`
      : `${saved} Nothing to pay. ${need ? `It needs ${need.replace(" to go ahead", "")} people to go ahead, and we’ll` : "We’ll"} email you 36 hours out either way.`])}
    ${dayBox(sc, p, c, { row: { label: c.n === 1 ? "Your place" : "Your places", bold: p.shoutFrom ? `Shouted by ${esc(p.shoutFrom)}` : "On us", second: c.goingAhead ? `${roomNow(c)}.` : need ? `${need}.` : c.held > 0 ? `${inAndRoom(c.held)}.` : null }, dots: c.max > 0 })}
    ${whoCard(sc, p, c)}
    ${p.newAccount ? filledButton(sc, loginUrl, "Set up my account") : whiteButton(sc, c.manageUrl, "Manage my booking")}
    ${links(sc, c)}
  `);
  return { subject: p.shoutFrom ? `${subjectDate(p.startsAt)}You’re in — ${p.shoutFrom} shouted you 🎁` : `${subjectDate(p.startsAt)}We’ve held you ${places} — on us 💛`, html };
}

// 10 — Your card didn't go through (a booking attempt that failed at the card step)
function cardFailed(p: AttendeeEmailPayload, c: Ctx) {
  const places = c.n === 1 ? "your place" : `your ${c.n} places`;
  const html = page("cream", (sc) => `
    ${h1(sc, "Your card didn’t go through.")}
    ${intro(sc, p, [
      `We couldn’t hold ${places} for <strong>${esc(p.sessionTitle)}</strong> because your card didn’t go through. ${esc(p.declineReason ?? "Your bank declined it.")}`,
      "<strong>Nothing was charged, and no place is held yet.</strong> Want to try again? It only takes a minute, and a different card works too.",
    ])}
    ${filledButton(sc, c.sessionUrl, "Hold my place")}
    ${links(sc, c)}
  `, { highlight: false });
  return { subject: `Your card didn’t go through — ${p.sessionTitle}`, html };
}

// 11 — We couldn't confirm your card (36 hrs out: it's going ahead, their card said no)
function cardConfirmFailed(p: AttendeeEmailPayload, c: Ctx) {
  const places = c.n === 1 ? "your place" : `your ${c.n} places`;
  const by = p.cardDeadline ? `by <strong>${esc(p.cardDeadline)}</strong>` : "at least 12 hours before it starts";
  const html = page("cream", (sc) => `
    ${h1(sc, "We couldn’t confirm your card.")}
    ${intro(sc, p, [
      `${c.ao ? `A quick one about <strong>${esc(p.sessionTitle)}</strong>. When` : `Good news first: <strong>${esc(p.sessionTitle)}</strong> is going ahead. 🎉 But when`} we went to confirm your card for ${places}, it didn’t go through. ${esc(p.declineReason ?? "Your bank declined it.")}`,
      `<strong>Nothing has been charged, and ${places === "your place" ? "your place is" : `${places} are`} still held for now.</strong> To keep ${c.n === 1 ? "it" : "them"}, update your card ${by}. It only takes a minute, and a different card works too.`,
      `If we don’t have a working card by then, ${c.n === 1 ? "your place goes" : "your places go"} back to the group.`,
    ])}
    ${filledButton(sc, `${c.manageUrl}/card`, "Update my card")}
    ${links(sc, c)}
  `, { highlight: false });
  return { subject: `Action needed: we couldn’t confirm your card — ${p.sessionTitle}`, html };
}

// 12 — Reminder: still no working card
function cardConfirmReminder(p: AttendeeEmailPayload, c: Ctx) {
  const places = c.n === 1 ? "your place" : `your ${c.n} places`;
  const by = p.cardDeadline ? `by <strong>${esc(p.cardDeadline)}</strong>` : "at least 12 hours before it starts";
  const html = page("cream", (sc) => `
    ${h1(sc, "Your place still needs a card.")}
    ${intro(sc, p, [
      `A quick reminder: we still couldn’t confirm your card for <strong>${esc(p.sessionTitle)}</strong>. Update it ${by} to keep ${places}.`,
      `After that, ${c.n === 1 ? "your place goes" : "your places go"} back to the group.`,
    ])}
    ${filledButton(sc, `${c.manageUrl}/card`, "Update my card")}
    ${links(sc, c)}
  `, { highlight: false });
  return { subject: `Reminder: your place needs a card — ${p.sessionTitle}`, html };
}

// 13 — Your place has been released (no working card by the deadline)
function cardPlaceReleased(p: AttendeeEmailPayload, c: Ctx) {
  const html = page("cream", (sc) => `
    ${h1(sc, c.n === 1 ? "Your place has been released." : "Your places have been released.")}
    ${intro(sc, p, [
      `We couldn’t confirm a card for <strong>${esc(p.sessionTitle)}</strong> in time, so ${c.n === 1 ? "your place has" : `your ${c.n} places have`} gone back to the group.`,
      "Still keen? If there’s still room, you can join again up to 30 minutes before it starts.",
    ])}
    ${filledButton(sc, c.sessionUrl, "Hold my place")}
    ${links(sc, c)}
  `, { highlight: false });
  return { subject: `Your place has been released — ${p.sessionTitle}`, html };
}

// 14 — How was your first Stretchy? (two days after someone's first session)
// "You moved the price": how many came and how far the price dropped (only
// when it did). Then rate it, same time next week, suggest, and share.
function firstStretchyFollowUp(p: AttendeeEmailPayload, c: Ctx) {
  const came = p.attendeeCount ?? 0;
  const final = p.unitPriceCents != null ? p.unitPriceCents / 100 : null;
  const moved = came > 0 && c.opening != null && final != null && final < c.opening;
  const share = generalShareMessage(APP_URL);
  const html = page("purple", (sc) => `
    ${h1(sc, "How was your first Stretchy? ☀️☕🍷")}${hey(sc, esc(p.name))}${moved ? card(sc, `${cardLabel(sc, "You moved the price 🙌")}${display(sc, `${came} OF YOU CAME`, 34, "0 0 6px")}${display(sc, `${money(c.opening!)} → ${money(final!)} EACH`, 22, "0 0 6px")}<p style="margin:0;font-size:14px;color:${sc.text};">More people, more vibes, more connection. 💛</p>`) : ""}${p.sessionId ? filledButton(sc, `${APP_URL}/rate/${p.sessionId}`, "⭐ Rate your Stretchy") : ""}${outlineButton(sc, p.nextSessionId ? `${APP_URL}/sessions/${p.nextSessionId}` : `${APP_URL}/sessions`, "🗓️ Same time next week?", 10)}${outlineButton(sc, `${APP_URL}/suggest`, "💡 Suggest a Stretchy", 10)}<div style="height:8px"></div>${card(sc, `${cardLabel(sc, "Share Stretchy 💛")}${display(sc, "STRETCHYYOGA.CO.NZ", 26, "0 0 12px")}${pillRow(sc, [
      { href: `https://wa.me/?text=${encodeURIComponent(share.body)}`, text: "WhatsApp" },
      { href: `sms:?&body=${encodeURIComponent(share.body)}`, text: "Text" },
      { href: `mailto:?subject=${encodeURIComponent(share.subject)}&body=${encodeURIComponent(share.body)}`, text: "Email" },
    ], "0 0 4px")}`)}${msg(sc, "👋 Did you say hello to someone new?")}${signOff(sc, "With gratitude")}
  `);
  return { subject: "How was your first Stretchy? ☀️☕🍷", html };
}

// 15 — Shout sent (to the person who shouted a mate a place). SOCIAL_BOOKING_BRIEF.md 4.
function shoutSent(p: AttendeeEmailPayload, c: Ctx) {
  const to = esc(p.shoutTo ?? "your mate");
  const claimUrl = p.shoutCode ? `${APP_URL}${claimPath(p.shoutCode)}` : null;
  const manageUrl = p.sessionId ? `${APP_URL}${shoutPath(p.sessionId)}` : `${APP_URL}/sessions`;
  const html = page("olive", (sc) => `
    ${h1(sc, "What a treat. 🎁")}${hey(sc, esc(p.name))}${msg(sc, `You've shouted ${to} a place at <strong>${esc(p.sessionTitle)}</strong>. Thanks for gifting a Stretchy session. It's a present of presence. 💛🧘`)}${msg(sc, p.shoutDeliver === "link" && claimUrl
      ? `Here's how it works: send ${to} their gift with the links below (it comes from you, not us). They claim their place in a minute, no card needed, and we'll send them all the details for the day.`
      : `Here's how it works: we've emailed ${to} their gift. They claim their place in a minute, no card needed, and we'll send them all the details for the day.`)}${p.shoutDeliver === "link" && claimUrl
      ? shareBox(sc, `Send ${to} their gift:`, [
          { href: `https://wa.me/?text=${encodeURIComponent(`I've shouted you a place at Stretchy 🎁 Claim it here: ${claimUrl}`)}`, icon: "whatsapp", alt: "WhatsApp" },
          { href: `sms:?&body=${encodeURIComponent(`I've shouted you a place at Stretchy 🎁 Claim it here: ${claimUrl}`)}`, icon: "text", alt: "Text" },
          { href: `mailto:?subject=${encodeURIComponent("I've shouted you a place at Stretchy 🎁")}&body=${encodeURIComponent(`Claim it here: ${claimUrl}`)}`, icon: "email", alt: "Email" },
          { href: manageUrl, icon: "link", alt: "Copy link" },
        ], `<p style="margin:14px 4px 0;font-size:13px;line-height:1.5;color:${sc.bg};word-break:break-all;">Or copy it: <a href="${claimUrl}" style="color:${sc.bg};font-weight:700;">${claimUrl.replace(/^https?:\/\//, "")}</a></p>`)
      : card(sc, `<p style="margin:0;font-size:15px;line-height:1.5;color:${sc.text};">📣 <strong>Give ${to} a heads-up</strong>, and ask them to check junk.</p>`)}${dayBox(sc, p, c)}${p.shoutPaid ? card(sc, `${cardLabel(sc, "What you paid")}${display(sc, esc(p.shoutPaid), 32, "0 0 4px")}<p style="margin:0;font-size:13px;color:${sc.text};">${c.pop ? (c.pop.drink ? `${esc(c.pop.drink.charAt(0).toUpperCase() + c.pop.drink.slice(1))} included.` : "All paid for.") : "Today, never more. Any difference comes back to your card 30 mins before."}</p>`) : ""}${whiteButton(sc, manageUrl, "Manage my shout")}${msg(sc, `We'll let you know when ${to} claims it.`)}${signOff(sc)}
  `);
  return { subject: `You've shouted ${p.shoutTo ?? "a mate"} a place 🎁`, html };
}

// 16 — Shout received (to the mate; the only email unless they claim). SOCIAL_BOOKING_BRIEF.md 4.
function shoutReceived(p: AttendeeEmailPayload, c: Ctx) {
  const from = esc(p.shoutFrom ?? "A mate");
  const claimUrl = p.shoutCode ? `${APP_URL}${claimPath(p.shoutCode)}` : c.sessionUrl;
  const html = page("orange", (sc) => `
    ${h1(sc, `${from} has a treat for you. 🎁`)}${hey(sc, esc(p.name))}${msg(sc, `${from} has shouted you a place at <strong>${esc(p.sessionTitle)}</strong>. It's all paid for.`)}${p.shoutNote ? card(sc, quote(sc, p.shoutNote, p.shoutFrom)) : ""}${dayBox(sc, p, c)}${msg(sc, "🧘 Yoga, then ☕ a Social Stretch.<br>💛 Never done yoga? Perfect. Every body welcome.")}${filledButton(sc, claimUrl, "Claim my place")}${msg(sc, `Takes a minute. No card needed.<br>Can't make it? <a href="${claimUrl}?cant=1" style="color:${sc.text};font-weight:700;">Let ${from} know</a>. We won't email you again.`)}${signOff(sc)}
  `);
  return { subject: `${p.shoutFrom ?? "A mate"} shouted you a place at Stretchy 🎁`, html };
}

// 16b — Your shout was claimed (to the giver). SOCIAL_BOOKING_BRIEF.md 4.
function shoutClaimed(p: AttendeeEmailPayload, c: Ctx) {
  const to = esc(p.shoutTo ?? "Your mate");
  const html = page("olive", (sc) => `
    ${h1(sc, `${to} claimed your shout. 🙌`)}${hey(sc, esc(p.name))}${msg(sc, `${to} is in for <strong>${esc(p.sessionTitle)}</strong>. We've sent them all the details for the day.`)}${dayBox(sc, p, c)}${whiteButton(sc, p.sessionId ? `${APP_URL}${shoutPath(p.sessionId)}` : `${APP_URL}/sessions`, "Manage my shout")}${signOff(sc)}
  `);
  return { subject: `${p.shoutTo ?? "Your mate"} claimed your shout 🙌`, html };
}

// 16c — Your shout's final price (to a giver who isn't coming themselves; givers
// who are coming get the same lines in their final-price email).
function shoutFinal(p: AttendeeEmailPayload) {
  const html = page("olive", (sc) => `
    ${h1(sc, "Your shout's final price. 🎁")}${hey(sc, esc(p.name))}${msg(sc, `<strong>${esc(p.sessionTitle)}</strong> starts soon, so the final price is in.`)}${shoutLinesBox(sc, p)}${signOff(sc)}
  `);
  return { subject: `Your shout's final price — ${p.sessionTitle}`, html };
}

// 16d — Called off (SOCIAL_BOOKING_BRIEF.md 4, "Cancelling").
//   giver: we called the session off. Re-book {Name} or a refund, their choice.
//   mate:  the giver cancelled the shout they'd claimed. Told kindly.
function shoutCalledOff(p: AttendeeEmailPayload, c: Ctx) {
  if (p.shoutRole === "mate") {
    const from = esc(p.shoutFrom ?? "Your mate");
    const html = page("cream", (sc) => `
    ${h1(sc, "Change of plan. 💛")}${hey(sc, esc(p.name))}${msg(sc, `${from} can't shout you a place at <strong>${esc(p.sessionTitle)}</strong> after all, so it's been cancelled. You don't pay a thing.`)}${msg(sc, `Still keen? There's often room. Hold your own place.${c.pop ? "" : " Once we’ve covered our session costs, the price drops for everyone."}`)}${filledButton(sc, c.sessionUrl, "Have a look")}${signOff(sc, "Hope to see you soon")}
  `);
    return { subject: `Change of plan — ${p.sessionTitle}`, html };
  }
  const to = esc(p.shoutTo ?? "your mate");
  const again = p.shoutId ? `${APP_URL}${againPath(p.shoutId)}` : `${APP_URL}/sessions`;
  const html = page("cream", (sc) => `
    ${h1(sc, "Not this time. 💛")}${hey(sc, esc(p.name))}${msg(sc, `We've had to call off <strong>${esc(p.sessionTitle)}</strong>, so ${to}'s place won't go ahead. If ${to} claimed it, we've let them know.`)}${p.shoutPaid ? card(sc, `${cardLabel(sc, "What you paid")}${display(sc, esc(p.shoutPaid), 32, "0 0 4px")}<p style="margin:0;font-size:13px;color:${sc.text};">Re-book ${to} at another session, or get it all back. Your choice.</p>`) : ""}${filledButton(sc, again, `Re-book ${to}`)}${outlineButton(sc, `${again}?refund=1`, "Refund me", 10)}${msg(sc, `No choice in 7 days? We'll refund you in full.`)}${signOff(sc, "Sorry about this")}
  `);
  return { subject: `Called off — ${p.shoutTo ?? "your mate"}'s place at ${p.sessionTitle}`, html };
}

// 16e — Your mate can't make it (to the giver). Up to 36 hrs out: refunded.
// Inside 36 hrs: no free cancelling, so the place is theirs to pass on.
function shoutReleased(p: AttendeeEmailPayload, c: Ctx) {
  const to = esc(p.shoutTo ?? "Your mate");
  const manageUrl = p.sessionId ? `${APP_URL}${shoutPath(p.sessionId)}` : `${APP_URL}/sessions`;
  const claimUrl = p.shoutCode ? `${APP_URL}${claimPath(p.shoutCode)}` : null;
  const html = page("cream", (sc) => p.shoutRefund ? `
    ${h1(sc, `${to} can't make it. 💛`)}${hey(sc, esc(p.name))}${msg(sc, `${to} can't make it to <strong>${esc(p.sessionTitle)}</strong>, so we've let their place go.`)}${card(sc, `${cardLabel(sc, "Back to your card")}${display(sc, esc(p.shoutRefund), 32, "0 0 4px")}<p style="margin:0;font-size:13px;color:${sc.text};">Refunded in full. It can take a few days to show.</p>`)}${filledButton(sc, manageUrl, "Shout someone else")}${signOff(sc)}
  ` : `
    ${h1(sc, `${to} can't make it. 💛`)}${hey(sc, esc(p.name))}${msg(sc, `${to} can't make it to <strong>${esc(p.sessionTitle)}</strong>. It's inside ${c.cancelHrs} hours, so no free cancelling, but the place is still yours to pass on.`)}${claimUrl ? card(sc, `${cardLabel(sc, "Send your gift link to someone else")}<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:${sc.text};word-break:break-all;"><a href="${claimUrl}" style="color:${sc.text};font-weight:700;">${claimUrl}</a></p>${pillRow(sc, [
      { href: `https://wa.me/?text=${encodeURIComponent(`I've shouted you a place at Stretchy 🎁 Claim it here: ${claimUrl}`)}`, text: "WhatsApp" },
      { href: `sms:?&body=${encodeURIComponent(`I've shouted you a place at Stretchy 🎁 Claim it here: ${claimUrl}`)}`, text: "Text" },
    ], "0 0 4px")}`) : ""}${c.pop ? "" : msg(sc, "Any difference from the final price comes back to your card 30 mins before.")}${whiteButton(sc, manageUrl, "Manage my shout", 10)}${signOff(sc)}
  `);
  return { subject: `${p.shoutTo ?? "Your mate"} can't make it — ${p.sessionTitle}`, html };
}

// 16f — Still unclaimed, 48 hrs out (to the giver, once).
function shoutUnclaimedNudge(p: AttendeeEmailPayload, c: Ctx) {
  const to = esc(p.shoutTo ?? "Your mate");
  const manageUrl = p.sessionId ? `${APP_URL}${shoutPath(p.sessionId)}` : `${APP_URL}/sessions`;
  const claimUrl = p.shoutCode ? `${APP_URL}${claimPath(p.shoutCode)}` : null;
  const html = page("olive", (sc) => `
    ${h1(sc, `${to} hasn't claimed it yet.`)}${hey(sc, esc(p.name))}${msg(sc, `The place you shouted ${to} at <strong>${esc(p.sessionTitle)}</strong> is still waiting. A quick nudge?`)}${claimUrl ? card(sc, `${cardLabel(sc, `Gift link for ${to}`)}<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:${sc.text};word-break:break-all;"><a href="${claimUrl}" style="color:${sc.text};font-weight:700;">${claimUrl}</a></p>${pillRow(sc, [
      { href: `https://wa.me/?text=${encodeURIComponent(`I've shouted you a place at Stretchy 🎁 Claim it here: ${claimUrl}`)}`, text: "WhatsApp" },
      { href: `sms:?&body=${encodeURIComponent(`I've shouted you a place at Stretchy 🎁 Claim it here: ${claimUrl}`)}`, text: "Text" },
    ], "0 0 4px")}`) : ""}${dayBox(sc, p, c)}${filledButton(sc, manageUrl, p.shoutDeliver === "email" ? "Send it again" : "Manage my shout")}${msg(sc, `Send it to someone else, or cancel. Free to cancel until ${c.cancelHrs} hours out.`)}${signOff(sc)}
  `);
  return { subject: `${p.shoutTo ?? "Your mate"} hasn't claimed their place yet`, html };
}

// 16g — Refunded (to the giver): they cancelled, chose a refund, or didn't choose in 7 days.
function shoutRefunded(p: AttendeeEmailPayload) {
  const to = esc(p.shoutTo ?? "your mate");
  const why =
    p.shoutWhy === "giver" ? `You've cancelled ${to}'s place at <strong>${esc(p.sessionTitle)}</strong>.${p.shoutDeliver === "link" ? " The gift link won't work any more." : ""}` :
    p.shoutWhy === "expired" ? `We called off <strong>${esc(p.sessionTitle)}</strong> a week ago, so we've refunded ${to}'s place.` :
    `Here's your refund for ${to}'s place at <strong>${esc(p.sessionTitle)}</strong>.`;
  const html = page("cream", (sc) => `
    ${h1(sc, "Refunded. 💛")}${hey(sc, esc(p.name))}${msg(sc, why)}${p.shoutRefund ? card(sc, `${cardLabel(sc, "Back to your card")}${display(sc, esc(p.shoutRefund), 32, "0 0 4px")}<p style="margin:0;font-size:13px;color:${sc.text};">Refunded in full. It can take a few days to show.</p>`) : ""}${filledButton(sc, `${APP_URL}/sessions`, "What's on")}${signOff(sc, "Hope to see you soon")}
  `);
  return { subject: `Refunded — ${p.shoutTo ?? "your mate"}'s place at ${p.sessionTitle}`, html };
}

// 17 — Meet your Stretchy Buddy (at 36 hrs out, once it's going ahead). SOCIAL_BOOKING_BRIEF.md 6.
function buddyIntro(p: AttendeeEmailPayload, c: Ctx) {
  const buddies = p.buddies ?? [];
  const manage = p.sessionId ? `${APP_URL}/hold/${p.sessionId}` : `${APP_URL}/sessions`;
  const html = page("blue", (sc) => `
    ${h1(sc, "Meet your Stretchy Buddy. 👋")}${hey(sc, esc(p.name))}${msg(sc, `See you at ${esc(p.sessionTitle)}. ${buddies.length > 1 ? "Your buddies are" : "Your buddy is"}`)}${card(sc, buddies.map((b, i) => `${display(sc, esc(b.name), 22, b.hello ? "0 0 12px" : "0", true)}${b.hello ? quote(sc, b.hello) : ""}`).join(`<div style="height:14px"></div>`))}${msg(sc, "👀 Look out for each other, then grab a ☕ at the Social Stretch.")}${pillRow(sc, [
      { href: `${manage}?buddy=1`, text: "Change my hello" },
      { href: `${manage}?buddy=off`, text: "Turn off buddy" },
      { href: `mailto:hello@stretchyyoga.co.nz?subject=${encodeURIComponent("Stretchy Buddy: something's not right")}`, text: "Something not right?" },
    ], "0 0 4px")}${whoCard(sc, p, c, { extras: false })}${signOff(sc)}${card(sc, `<p style="margin:0;font-size:13px;line-height:1.5;color:${sc.text};">🔒 We only shared first names and Say hello lines. Want to stay in touch? Connect in person, the old fashioned way.<br>Uneven numbers? Some of you are in a small group instead of a pair.</p>`)}
  `);
  return { subject: "Meet your Stretchy Buddy 👋", html };
}

// 18 — Only one buddy-upper (at 36 hrs out). SOCIAL_BOOKING_BRIEF.md 6.
// Wording: Kimberley, 2 Dec 2026 ("no digital buddies this week").
function buddySolo(p: AttendeeEmailPayload, c: Ctx) {
  const manage = p.sessionId ? `${APP_URL}/hold/${p.sessionId}` : `${APP_URL}/sessions`;
  const gem = p.gemName ? `${esc(p.gemName)}, your GEM` : "your GEM";
  const teacher = p.teacherName ? `${esc(p.teacherName)}, your teacher` : "your teacher";
  const html = page("blue", (sc) => `
    ${h1(sc, "No digital buddies this week. 👋")}${hey(sc, esc(p.name))}${msg(sc, `See you at ${esc(p.sessionTitle)}. You're the only one on Buddy Me Up this time, so no digital buddies this week.`)}${msg(sc, `But turn up in person and there are plenty of people to say hi to in real life. When in doubt, find ${gem}, or ${teacher}. They'll help you meet people.`)}${p.ownHello ? `${msg(sc, "And use your hello in person too:")}${card(sc, quote(sc, p.ownHello))}` : ""}${msg(sc, "If someone else switches on Buddy Me Up before joining closes, we'll match you up and let you know. If not, give it another go next time.")}${whoCard(sc, p, c, { extras: false })}${whiteButton(sc, manage, "Manage my booking", 10)}${pillRow(sc, [{ href: `${manage}?buddy=off`, text: "Turn off buddy" }], "0 0 4px")}${signOff(sc)}
  `);
  return { subject: "Buddy Me Up: no digital buddies this week", html };
}

// ── Pop-ups · set price (lib/popup.ts, KINSHIP_POPUPS_BRIEF.md) ──────────────
// One price with the drink included, free to cancel up to 24 hours before, and a
// weather call the night before. Never mentions price drops or a minimum.

/** "$30, with your coffee, matcha or tea included" (one place or several). */
function popupPriceRow(p: AttendeeEmailPayload, c: Ctx): Row {
  const pop = c.pop!;
  const drink = pop.drink ? `${esc(pop.drink.charAt(0).toUpperCase() + pop.drink.slice(1))} included.` : null;
  if (p.isComp) return { label: "Price", bold: "Nothing to pay", second: drink };
  return c.n === 1
    ? { label: "Price", bold: popupPrice(pop), second: drink }
    : { label: "Price", bold: `${popupPrice({ ...pop, price: pop.price * c.n })} for your ${c.n} places`, second: `${popupPrice(pop)} each. ${drink ?? ""}`.trim() };
}
function popupRows(c: Ctx, canStillCancel: boolean): (Row | false)[] {
  const pop = c.pop!;
  return [
    { label: `Up to ${c.cancelHrs} hrs before`, bold: canStillCancel ? "Free to cancel" : "Free cancelling has closed", second: null },
    !!pop.outdoors && { label: "The night before", bold: "We make the weather call", second: POPUP_WEATHER },
    { label: "30 mins before", bold: `We charge your card ${c.n === 1 ? popupPrice(pop) : popupPrice({ ...pop, price: pop.price * c.n })}`, second: null },
  ];
}
const popupCanCancel = (p: AttendeeEmailPayload, c: Ctx) => !p.startsAt || Date.now() < new Date(p.startsAt).getTime() - c.cancelHrs * 3600_000;
/** "We share your first name with Kinship…" */
const popupPrivacy = (sc: Scheme, c: Ctx) => {
  const line = popupNamesLine(c.pop!);
  return line ? `<p style="font-size:13px;line-height:1.5;color:${sc.text};margin:0 0 14px;">${esc(line)}</p>` : "";
};

// 1 (pop-up) — Your place is held
function popupHeld(p: AttendeeEmailPayload, c: Ctx) {
  const pop = c.pop!;
  const free = popupCanCancel(p, c);
  const held = c.n === 1 ? "Your place is held" : `Your ${c.n} places are held`;
  const html = page("olive", (sc) => `
    ${h1(sc, `${held}. 🙌`)}
    ${intro(sc, p, [
      `<strong>We can’t wait to move with ${youOrCrew(c.n)}${pop.outdoors ? " outside" : ""}${pop.venueShort ? ` at ${esc(pop.venueShort)}` : ""}.</strong>`,
      `It’s ${esc(popupPriceWith(pop))}${c.n > 1 ? ", each" : ""}. Nothing’s charged yet${free ? `, and it’s free to cancel up to ${c.cancelHrs} hours before` : ""}.${pop.outdoors ? " We’ll make the weather call the night before and let you know." : ""}`,
    ])}
    ${dayBox(sc, p, c, { row: popupPriceRow(p, c) })}
    ${whoCard(sc, p, c)}
    ${whiteButton(sc, c.manageUrl, "Manage my booking")}
    ${greyRows(sc, popupRows(c, free))}
    ${popupPrivacy(sc, c)}
    ${links(sc, c)}
  `);
  return { subject: `${subjectDate(p.startsAt)}${held} — ${p.sessionTitle}`, html };
}

// 4 (pop-up) — 36 hrs out: the details again. Still free to cancel until 24 hrs before.
function popupSoon(p: AttendeeEmailPayload, c: Ctx) {
  const pop = c.pop!;
  const free = popupCanCancel(p, c);
  const html = page("olive", (sc) => `
    ${h1(sc, c.n === 1 ? "Thanks for holding your place." : `Thanks for holding your ${c.n} places.`)}
    ${intro(sc, p, [
      `Here’s everything you need for the day.${pop.outdoors ? " We’ll make the weather call the night before and let you know." : ""}${p.isComp ? ` ${nothingToPay(p)}` : free ? ` Plans changed? It’s free to cancel up to ${c.cancelHrs} hours before.` : ""}`,
    ])}
    ${dayBox(sc, p, c, { row: popupPriceRow(p, c) })}
    ${whoCard(sc, p, c)}
    ${whiteButton(sc, c.manageUrl, "Manage my booking")}
    ${p.isComp ? "" : greyRows(sc, popupRows(c, free))}
    ${popupPrivacy(sc, c)}
    ${links(sc, c)}
  `);
  return { subject: `${subjectDate(p.startsAt)}See you soon — ${p.sessionTitle}`, html };
}

// 5 (pop-up) — Still room (people who tapped ♡)
function popupStillRoom(p: AttendeeEmailPayload, c: Ctx) {
  const pop = c.pop!;
  const html = page("olive", (sc) => `
    ${h1(sc, "There’s still room. 👋")}
    ${intro(sc, p, [`There’s still room at ${esc(p.sessionTitle)}, and you can join up to <strong>30 minutes before</strong>. It’s ${esc(popupPriceWith(pop))}. Come move with us.`])}
    ${filledButton(sc, c.sessionUrl, "Hold my place")}
    <div style="height:6px;"></div>
    ${greyRows(sc, popupRows(c, popupCanCancel(p, c)))}
    ${links(sc, c)}
  `);
  return { subject: `${subjectDate(p.startsAt)}Still room — ${p.sessionTitle}`, html };
}

// 6 (pop-up) — Charged, 30 mins before
function popupCharged(p: AttendeeEmailPayload, c: Ctx) {
  const pop = c.pop!;
  const cents = (p.unitPriceCents ?? Math.round(pop.price * 100)) * c.n;
  const total = popupPrice({ ...pop, price: cents / 100 });
  const html = page("olive", (sc) => `
    ${h1(sc, "See you shortly. 🕺")}
    ${intro(sc, p, [`<strong>${p.isComp ? nothingToPay(p) : `We’ve charged your card ${total}${c.n > 1 ? ` for your ${c.n} places` : ""}${pop.drink ? `, ${esc(pop.drink)} included` : ""}.`}</strong> Here’s everything you need for today.`])}
    ${shoutLinesBox(sc, p)}
    ${dayBox(sc, p, c, { row: popupPriceRow(p, c) })}
    ${whiteButton(sc, c.manageUrl, "Manage my booking")}
    ${links(sc, c)}
  `);
  return { subject: `See you shortly — ${p.sessionTitle}`, html };
}

// ── Pop-ups: the weather call and the waitlist ───────────────────────────────
// Wording agreed with Kimberley ("Kinship pop-ups - comms plan and copy").

const capital = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
/** "Kinship" · "on the lawn at Kinship, Takapuna" */
function popupPlace(p: AttendeeEmailPayload, c: Ctx) {
  const short = c.pop?.venueShort || p.venue || p.sessionTitle;
  const suburb = suburbOf({ location_address: p.locationAddress, title: p.sessionTitle });
  const where = `${/\blawn\b/i.test(c.pop?.intro ?? "") ? "on the lawn" : "outside"} at ${short}${suburb && !short.includes(suburb) ? `, ${suburb}` : ""}`;
  return { short, where };
}

function weatherOn(p: AttendeeEmailPayload, c: Ctx) {
  const { short, where } = popupPlace(p, c);
  const day = p.startsAt ? relativeDay(p.startsAt) : "tomorrow";
  const html = page("olive", (sc) => `
    ${h1(sc, `We’re on for ${day}. ☀️`)}
    ${intro(sc, p, [`The weather’s looking good, so we’re on. <strong>${c.t?.startTime ?? ""} ${esc(where)}.</strong> BYO mat (a towel underneath helps) and we’ll see you there.`])}
    ${dayBox(sc, p, c, { row: popupPriceRow(p, c) })}
    ${whiteButton(sc, c.manageUrl, "Manage my booking")}
    ${links(sc, c)}
  `);
  return { subject: `We’re on for ${day} at ${short} ☀️`, html };
}

function weatherOff(p: AttendeeEmailPayload, c: Ctx) {
  const { short } = popupPlace(p, c);
  const day = p.startsAt ? relativeDay(p.startsAt) : "tomorrow";
  const which = day === "today" || day === "tomorrow" ? `${day}’s session` : `our session on ${day}`;
  const html = page("cream", (sc) => `
    ${h1(sc, "Called off. 💛")}
    ${hey(sc, esc(p.name))}
    ${msg(sc, `The weather’s not playing nice, so we’ve called off ${which}. <strong>This one’s on us, so you won’t be charged.</strong> We’ll let you know as soon as we have a new date.`)}
    ${signOff(sc, "See you soon")}
    ${filledButton(sc, `${APP_URL}/sessions`, "See what’s on")}
    ${links(sc, c)}
  `, { highlight: false });
  return { subject: `${capital(day)} at ${short} is called off`, html };
}

function weatherMoved(p: AttendeeEmailPayload, c: Ctx) {
  const { short } = popupPlace(p, c);
  const day = p.movedFrom ? relativeDay(p.movedFrom) : "tomorrow";
  const to = p.startsAt ? longDay(p.startsAt) : "a new date";
  // A shouted place that's still unclaimed: its giver looks after it.
  const giver = !!p.shoutTo;
  const saved = giver ? `${esc(p.shoutTo!)}’s place is` : c.n > 1 ? `Your ${c.n} places are` : "Your place is";
  const manage = giver && p.sessionId ? `${APP_URL}${shoutPath(p.sessionId)}` : c.manageUrl;
  const html = page("cream", (sc) => `
    ${h1(sc, `New date: ${to}. 🗓`)}
    ${intro(sc, p, [`The weather’s not playing nice, so we’re moving to <strong>${to}, ${c.t?.startTime ?? ""}</strong>. ${saved} saved for the new date. If that doesn’t work, you can cancel for free.`])}
    ${dayBox(sc, p, c, giver ? undefined : { row: popupPriceRow(p, c) })}
    ${whiteButton(sc, manage, giver ? "Manage my shout" : c.n > 1 ? "Cancel my places" : "Cancel my place")}
    ${giver || p.isComp ? "" : greyRows(sc, popupRows(c, true))}
    ${links(sc, c)}
  `);
  return { subject: `${capital(day)} at ${short} is moving to ${to}`, html };
}

const leaveLine = (sc: Scheme, p: AttendeeEmailPayload, before: string) =>
  msg(sc, `${before}<a href="${leaveUrl(p)}" style="color:${sc.text};font-weight:700;">Leave the waitlist</a>.`);

function waitlistJoined(p: AttendeeEmailPayload, c: Ctx) {
  const { short } = popupPlace(p, c);
  const html = page("olive", (sc) => `
    ${h1(sc, "You’re on the waitlist. 🤞")}
    ${hey(sc, esc(p.name))}
    ${msg(sc, `${esc(short)} on ${p.startsAt ? longDay(p.startsAt) : "the day"} is full, but you’re on the waitlist. If someone cancels, we’ll email you straight away. <strong>The first person to hold the place gets it</strong>, so keep an eye on your inbox.`)}
    ${leaveLine(sc, p, "No card needed until you hold a place. You can leave the waitlist any time: ")}
    ${msg(sc, "We only use your email to let you know about this session.")}
    ${signOff(sc, "See you there (fingers crossed)")}
    ${links(sc, c)}
  `);
  return { subject: `You’re on the waitlist: ${short}, ${p.startsAt ? formatDay(p.startsAt) : ""}`, html };
}

function waitlistPlaceOpen(p: AttendeeEmailPayload, c: Ctx) {
  const { short } = popupPlace(p, c);
  const teacher = (p.teacherName ?? "").trim().split(/\s+/)[0];
  const free = popupCanCancel(p, c);
  const html = page("orange", (sc) => `
    ${h1(sc, "A place just opened up. 👀")}
    ${hey(sc, esc(p.name))}
    ${msg(sc, `Good news: a place has opened up for ${esc((p.teacherStyle ?? "yoga").toLowerCase())} at ${esc(short)} on <strong>${p.startsAt ? `${longDay(p.startsAt)}, ${formatTime(p.startsAt)}` : ""}</strong>${teacher ? `, with ${esc(teacher)}` : ""}.`)}
    ${msg(sc, "It’s first in, first served, so if you want it, grab it now.")}
    ${filledButton(sc, `${c.sessionUrl}?waitlist=1`, "Hold my place")}
    ${msg(sc, `${c.pop ? esc(popupPriceWith(c.pop)) : ""}. ${free ? `Free to cancel up to ${c.cancelHrs} hours before.` : "It’s close to the day, so no free cancelling on this one."}`)}
    ${signOff(sc)}
    ${leaveLine(sc, p, "Not keen any more? ")}
    ${links(sc, c)}
  `);
  return { subject: `A place just opened up at ${short}, ${p.startsAt ? formatDay(p.startsAt) : ""}`, html };
}

export function renderAttendeeEmail(type: AttendeeEmailType, p: AttendeeEmailPayload): { subject: string; html: string } {
  currentFooter = footerFor(type, p);
  try {
    return renderBody(type, p);
  } finally {
    currentFooter = undefined;
  }
}

function renderBody(type: AttendeeEmailType, p: AttendeeEmailPayload): { subject: string; html: string } {
  const c = context(p);
  switch (type) {
    case "hold_confirmed": return placeHeld(p, c);
    case "almost_there": return soClose(p, c);
    case "session_going_ahead": return goingAhead(p, c);
    case "session_confirmed_open": return stillRoom(p, c);
    case "price_locked": return finalPrice(p, c);
    case "session_cancelled": return notThisTime(p, c);
    case "hold_cancelled": return holdCancelled(p);
    case "comp_hold_confirmed": return placeOnUs(p, c);
    case "booking_card_failed": return cardFailed(p, c);
    case "first_stretchy_followup": return firstStretchyFollowUp(p, c);
    case "card_confirm_failed": return cardConfirmFailed(p, c);
    case "card_confirm_reminder": return cardConfirmReminder(p, c);
    case "card_place_released": return cardPlaceReleased(p, c);
    case "shout_sent": return shoutSent(p, c);
    case "shout_received": return shoutReceived(p, c);
    case "shout_claimed": return shoutClaimed(p, c);
    case "shout_final": return shoutFinal(p);
    case "shout_called_off": return shoutCalledOff(p, c);
    case "shout_released": return shoutReleased(p, c);
    case "shout_unclaimed_nudge": return shoutUnclaimedNudge(p, c);
    case "shout_refunded": return shoutRefunded(p);
    case "buddy_intro": return buddyIntro(p, c);
    case "buddy_solo": return buddySolo(p, c);
    case "weather_on": return weatherOn(p, c);
    case "weather_off": return weatherOff(p, c);
    case "weather_moved": return weatherMoved(p, c);
    case "waitlist_joined": return waitlistJoined(p, c);
    case "waitlist_place_open": return waitlistPlaceOpen(p, c);
  }
}
