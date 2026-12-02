// ─────────────────────────────────────────────────────────────────────────────
// "Always going ahead" (Kimberley, 2 Dec 2026).
//
// Until the end of February 2027, every Stretchy goes ahead whatever the
// numbers: at 36 hours out it's confirmed (like HQ's Keep alive), never called
// off for being under the minimum. The minimum still matters for the price:
// once we've covered our session costs, the price drops for everyone with each
// extra person.
//
// The usual system (go ahead only with enough people, otherwise called off and
// you pay nothing) and its wording are kept in the code, untouched. They come
// back on their own for sessions starting from 1 March 2027, or sooner if this
// date is moved. Words: STRETCHY_WORDS.md, "Always going ahead".
// ─────────────────────────────────────────────────────────────────────────────

/** Sessions starting before this go ahead whatever the numbers. */
export const ALWAYS_ON_UNTIL = new Date("2027-03-01T00:00:00+13:00");

/** Does this session go ahead whatever the numbers? */
export function alwaysOn(startsAt: string | Date | null | undefined): boolean {
  if (!startsAt) return alwaysOnNow();
  return new Date(startsAt).getTime() < ALWAYS_ON_UNTIL.getTime();
}

/** For site-wide copy (home, FAQ, terms): is the always-going-ahead period on right now? */
export function alwaysOnNow(now = new Date()): boolean {
  return now.getTime() < ALWAYS_ON_UNTIL.getTime();
}

// ── The words (STRETCHY_WORDS.md) ────────────────────────────────────────────
/** Up to 36 hrs out. */
export const AO_FREE = "Free to cancel up to 36 hours out. There’s room for more, so rally the mates!";
/** 36 hrs → 30 mins out. */
export const AO_ROOM = "More people can join. Once we’ve covered our session costs, the price drops for everyone. No free cancelling from here.";
/** 36 hrs → 30 mins out, joining right now (already past 36 hrs). */
export const AO_ROOM_NOW = "Join now and you’re in straight away. Once we’ve covered our session costs, the price drops for everyone.";
/** One-line price explainer. */
export const AO_PRICE = "Once we’ve covered our session costs, the price drops for everyone.";
/** Short price line (pop-ups, cards, newsletters). */
export const AO_PRICE_SHORT = "Drops once we’ve covered our session costs.";

/**
 * "How it works", always-going-ahead version (Kimberley, 2 Dec 2026): four
 * steps, with the old 02 and 03 combined. The usual five steps stay in
 * components/marketing/HowItWorks.tsx and components/HowToStretchy.tsx.
 */
export const AO_STEPS: { n: string; timing: string; title: string; body: string }[] = [
  {
    n: "01",
    timing: "NOW",
    title: "Hold your place",
    body: "The most you’ll ever pay. Free to cancel up to 36 hours out. Once we cover our session costs, the price starts to split between everyone.",
  },
  {
    n: "02",
    timing: "36 HRS → 30 MINS OUT",
    title: "Going ahead. Still room to join",
    body: "No free cancelling from here. Once we’ve covered our session costs, watch the price drop as more people join. Move the price, move together.",
  },
  {
    n: "03",
    timing: "30 MINS OUT",
    title: "Final price charged",
    body: "Joining closes and we charge your card the final price. The more who joined, the less it is. Never more than the max price shown.",
  },
  {
    n: "04",
    timing: "ON THE DAY",
    title: "Move, then the Social Stretch",
    body: "Your teacher guides the practice, our Good Energy Managers bring the vibes. Then coffee after, pay your own way.",
  },
];

/** The line under "How it works", always-going-ahead version. */
export const AO_HOW_INTRO = "Every Stretchy is going ahead. Once we’ve covered our session costs, everyone who joins brings the price down for the whole room. (Yes, people-powered pricing.)";
