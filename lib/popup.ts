// ─────────────────────────────────────────────────────────────────────────────
// Pop-up · set price sessions (KINSHIP_POPUPS_BRIEF.md section 2). First used
// for the Kinship pop-ups, summer 2027.
//
// A pop-up is a usual session with a `popup` setting (sessions.popup, see
// lib/supabase/migrations/2026-12-21_popup_set_price.sql). What's different:
//   - one set price (the database keeps every price sum at exactly this)
//   - free to cancel up to `freeCancelHours` before (24), not 36
//   - always goes ahead: no minimum shown, never called off for numbers
//   - a drink included in the ticket
//   - its own photo, headline and intro
//
// Copy rule: never mention People-powered Pricing, price drops, "goes ahead
// at" or "never more than" on a pop-up. Customer copy just says "$30".
// The drink is "included in your ticket", never "free" or "on us".
// ─────────────────────────────────────────────────────────────────────────────

import { GO_NO_GO_HOURS } from "@/lib/sessionTimes";

export type Popup = {
  price: number;
  freeCancelHours?: number;
  drink?: string;
  photo?: string;
  headline?: string;
  intro?: string;
  /** Short venue name for copy and the morning name list: "Kinship". */
  venueShort?: string;
  /** Outside: adds the weather call and "yoga outside". */
  outdoors?: boolean;
  /** What the venue gets per ticket, incl. GST (Kinship: $15 + GST = $17.25). HQ only. */
  perPerson?: number;
};

/** A session's pop-up setting, or null for a usual session. Tolerates junk. */
export function popupOf(s: object | null | undefined): Popup | null {
  const p = (s as { popup?: unknown } | null | undefined)?.popup as Partial<Popup> | null | undefined;
  if (!p || typeof p !== "object" || typeof p.price !== "number" || !(p.price > 0)) return null;
  return p as Popup;
}

/** Hours before the start that free cancelling ends: 24 for pop-ups, 36 otherwise. */
export function freeCancelHours(s: object | null | undefined): number {
  const p = popupOf(s);
  const h = p?.freeCancelHours;
  return typeof h === "number" && h > 0 ? h : GO_NO_GO_HOURS;
}

/** When free cancelling ends for this session. */
export function freeCancelEnds(s: { starts_at: string | number | Date; popup?: unknown }): Date {
  return new Date(new Date(s.starts_at).getTime() - freeCancelHours(s) * 60 * 60 * 1000);
}

/** Can this session still be cancelled for free right now? */
export function canCancelFree(s: { starts_at: string | number | Date; popup?: unknown }, now: Date = new Date()): boolean {
  return now.getTime() < freeCancelEnds(s).getTime();
}

/** "$30" — whole dollars without cents. */
export function popupPrice(p: Popup): string {
  return Number.isInteger(p.price) ? `$${p.price}` : `$${p.price.toFixed(2)}`;
}

/** "coffee, matcha or tea" → "$30 · coffee, matcha or tea included" (session card). */
export function popupPriceLine(p: Popup): string {
  return p.drink ? `${popupPrice(p)} · ${p.drink} included` : popupPrice(p);
}

/** "$30. Your coffee, matcha or tea is included in your ticket." (session page) */
export function popupPriceSentence(p: Popup): string {
  return p.drink ? `${popupPrice(p)}. Your ${p.drink} is included in your ticket.` : `${popupPrice(p)}.`;
}

/** "$30, with your coffee, matcha or tea included." (emails) */
export function popupPriceWith(p: Popup): string {
  return p.drink ? `${popupPrice(p)}, with your ${p.drink} included` : popupPrice(p);
}

/** "Free to cancel up to 24 hours before." */
export function popupFreeCancel(s: object): string {
  return `Free to cancel up to ${freeCancelHours(s)} hours before.`;
}

/** The weather line on the session page. */
export const POPUP_WEATHER =
  "Weather’s on us: if we call it off, you don’t pay. If we can move it to another date, we’ll let you know first, and you can keep your place or cancel for free.";

/** The privacy line about first names (session page). */
export function popupNamesLine(p: Popup): string | null {
  return p.venueShort
    ? `We share your first name with ${p.venueShort} on the morning so they know who’s on the coffee tab. That’s all they get.`
    : null;
}

/** "Saturday 30 January" */
export function longDay(startsAt: string | number | Date): string {
  return new Date(startsAt).toLocaleDateString("en-NZ", { timeZone: "Pacific/Auckland", weekday: "long", day: "numeric", month: "long" }).replace(",", "");
}
