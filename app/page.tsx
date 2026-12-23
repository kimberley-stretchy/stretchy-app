// Marketing homepage — server component, fetches real upcoming sessions + suggestions.
// Revalidate periodically rather than baking data in at build time (plain supabase-js
// gives Next no signal to treat this route as dynamic, so it'd otherwise go fully static).
export const revalidate = 60;

import { createClient } from "@supabase/supabase-js";
import { alwaysOnNow } from "@/lib/alwaysOn";
import MarketingNav from "@/components/marketing/MarketingNav";
import Hero from "@/components/marketing/Hero";
import WhatStretchyIs from "@/components/marketing/WhatStretchyIs";
import HowItWorks, { type LastSession } from "@/components/marketing/HowItWorks";
import WhatsOnNext, { type MarketingSession } from "@/components/marketing/WhatsOnNext";
import SuggestBand, { type MarketingSuggestion } from "@/components/marketing/SuggestBand";
import SocialStretchBand from "@/components/marketing/SocialStretchBand";
import BuddyBand from "@/components/marketing/BuddyBand";
import StretchyFundBand from "@/components/marketing/StretchyFundBand";
import OpportunitiesBand from "@/components/marketing/OpportunitiesBand";
import Testimonials from "@/components/marketing/Testimonials";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import TestingPopup from "@/components/marketing/TestingPopup";
import { calculatePrice } from "@/lib/pricing";

function getAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

// The most recent session that ran and charged: how many people joined and the
// final price each paid. Shown in How it works step 04 as social proof, and
// updates itself after every session. Same formula the charge uses.
async function getLastSession(): Promise<LastSession | null> {
  const admin = getAdmin();
  const { data: s } = await admin
    .from("sessions")
    .select("id, title, starts_at, cost_base, revenue_target, min_attendees")
    .in("state", ["locked", "completed"])
    .eq("is_draft", false)
    .lt("starts_at", new Date().toISOString())
    .order("starts_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!s) return null;
  const { data: holds } = await admin.from("holds").select("quantity").eq("session_id", s.id).eq("state", "charged");
  const people = (holds ?? []).reduce((n, h) => n + (h.quantity ?? 1), 0);
  if (people < s.min_attendees) return null;
  return {
    title: s.title,
    startsAt: s.starts_at,
    people,
    finalPrice: calculatePrice(s.cost_base, s.revenue_target, people),
    maxPrice: calculatePrice(s.cost_base, s.revenue_target, s.min_attendees),
  };
}

async function getUpcomingSessions(): Promise<{ open: MarketingSession[]; notify: MarketingSession[] }> {
  const admin = getAdmin();

  const { data: all, error } = await admin
    .from("sessions")
    .select(`
      id, title, movement_type, starts_at, duration_mins, location_name,
      cost_base, revenue_target, min_attendees, max_attendees,
      social_stretch_venue, social_stretch_note, state,
      hosts!host_id ( name )
    `)
    .in("state", ["open", "confirmed"])
    .eq("is_draft", false)
    .gt("starts_at", new Date().toISOString())
    .order("starts_at", { ascending: true })
    .limit(300);

  if (error) console.error("getUpcomingSessions error:", error.message);
  if (!all || all.length === 0) return { open: [], notify: [] };

  // The next three sessions, plus the first session of any other location /
  // time (St Heliers | Evening, Ponsonby | Evening…) so people can see what's
  // coming, however far out it is. New locations appear here by themselves.
  const key = (t: string | null) => (t ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const shown = new Set(all.slice(0, 3).map((s) => key(s.title)));
  const firstOfEach = all.slice(3).filter((s) => {
    const k = key(s.title);
    if (shown.has(k)) return false;
    shown.add(k);
    return true;
  });
  const sessions = [...all.slice(0, 3), ...firstOfEach];

  const sessionIds = sessions.map((s) => s.id);
  const { data: holds } = await admin
    .from("holds")
    .select("session_id, quantity")
    .in("session_id", sessionIds)
    .eq("state", "active");

  // Sum quantity, not row count — one hold row can represent more than one spot.
  const holdCounts: Record<string, number> = {};
  (holds ?? []).forEach((h) => {
    holdCounts[h.session_id] = (holdCounts[h.session_id] ?? 0) + (h.quantity ?? 1);
  });

  // Pop-up · set price settings (lib/popup.ts), read separately so the home
  // page still loads if that column hasn't been added yet.
  const { data: pops, error: popErr } = await admin.from("sessions").select("id, popup").in("id", sessionIds).not("popup", "is", null);
  const popupById = new Map<string, unknown>(popErr ? [] : (pops ?? []).map((r) => [r.id as string, r.popup]));

  const mapped: MarketingSession[] = sessions.map((s) => ({
    id: s.id,
    title: s.title,
    movement_type: s.movement_type,
    starts_at: s.starts_at,
    duration_mins: s.duration_mins,
    location_name: s.location_name,
    cost_base: s.cost_base,
    revenue_target: s.revenue_target,
    min_attendees: s.min_attendees,
    max_attendees: s.max_attendees,
    current_holds: holdCounts[s.id] ?? 0,
    social_stretch_venue: s.social_stretch_venue,
    social_stretch_note: s.social_stretch_note,
    teacher_name: (s.hosts as unknown as { name: string } | null)?.name ?? null,
    state: s.state,
    popup: popupById.get(s.id) ?? null,
  }));

  // One-off (Kimberley, 24 Dec 2026): while St Heliers 7 Jan is the first big card,
  // Ponsonby 14 Jan takes the second and St Heliers 14 Jan goes underneath, so
  // people see different sessions. Once 7 Jan has been, the usual order is back
  // by itself and this can be deleted.
  const isOn = (m: MarketingSession | undefined, place: string, day: string) =>
    !!m && key(m.title ?? null).startsWith(place) &&
    new Date(m.starts_at).toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" }) === day;
  if (isOn(mapped[0], "st heliers", "2027-01-07") && isOn(mapped[1], "st heliers", "2027-01-14") && isOn(mapped[2], "ponsonby", "2027-01-14")) {
    [mapped[1], mapped[2]] = [mapped[2], mapped[1]];
  }

  return {
    open: mapped.slice(0, 2),
    notify: mapped.slice(2),
  };
}

// The Stretchy donation: $10 for every session that actually ran this
// Stretchy Summer Season, going to Cancer Support NZ at the end of it.
// "Ran" = went ahead (locked, or completed afterwards) and its start time has
// passed — so it ticks up by itself after each session, and September's test
// sessions (before the season) don't count.
const DONATION_SEASON_START = "2026-10-01T00:00:00+13:00";
const DONATION_PER_SESSION = 10;

async function getFundTotal(): Promise<number> {
  const admin = getAdmin();
  const { count } = await admin
    .from("sessions")
    .select("id", { count: "exact", head: true })
    .in("state", ["locked", "completed"])
    .gte("starts_at", DONATION_SEASON_START)
    .lte("starts_at", new Date().toISOString());
  return (count ?? 0) * DONATION_PER_SESSION;
}

async function getTopSuggestions(): Promise<MarketingSuggestion[]> {
  const admin = getAdmin();
  const { data } = await admin
    .from("suggestions")
    .select("id, session_type, preferred_neighbourhood, preferred_time, notes, vote_count")
    .order("vote_count", { ascending: false })
    .limit(4);
  return data ?? [];
}

// Next occurrence of a given weekday at a given hour, so placeholder examples always read as "upcoming".
function nextDateAt(weekday: number, hour: number, minute = 0): string {
  const now = new Date();
  const d = new Date(now);
  d.setHours(hour, minute, 0, 0);
  let diff = (weekday - d.getDay() + 7) % 7;
  if (diff === 0 && d <= now) diff = 7;
  d.setDate(d.getDate() + diff);
  return d.toISOString();
}

// Example content from the design file — shown only when there isn't enough real data yet,
// so the homepage never looks empty. Same numbers as the design source for exact pricing.
const PLACEHOLDER_SESSIONS: MarketingSession[] = [
  {
    id: "placeholder-herne-bay",
    movement_type: "yoga",
    starts_at: nextDateAt(0, 9), // Sunday 9am
    duration_mins: 60,
    location_name: "Herne Bay",
    cost_base: 201.25,
    revenue_target: 200,
    min_attendees: 14,
    max_attendees: 32,
    current_holds: 18,
    social_stretch_venue: "Honey Sundays · café",
    social_stretch_note: "Straight after · 3 min walk",
    teacher_name: "Kimberley Torrie",
    isPlaceholder: true,
  },
  {
    id: "placeholder-grey-lynn",
    movement_type: "yoga",
    starts_at: nextDateAt(3, 18, 30), // Wednesday 6:30pm
    duration_mins: 60,
    location_name: "Grey Lynn",
    cost_base: 141.25,
    revenue_target: 200,
    min_attendees: 12,
    max_attendees: 22,
    current_holds: 9,
    social_stretch_venue: "Freida Margolis · bar",
    social_stretch_note: "Straight after · next door",
    teacher_name: "Kimberley Torrie",
    isPlaceholder: true,
  },
];

const PLACEHOLDER_SUGGESTIONS: MarketingSuggestion[] = [
  { id: "placeholder-westhaven", session_type: "yoga", preferred_neighbourhood: "Westhaven", preferred_time: "Saturday", notes: "Morning · vinyasa · 60 min · café after", vote_count: 41, isPlaceholder: true },
  { id: "placeholder-pt-chev", session_type: "yoga", preferred_neighbourhood: "Pt Chev", preferred_time: "Evening", notes: "Weekday · restorative · 60 min · bar after", vote_count: 28, isPlaceholder: true },
  { id: "placeholder-takapuna", session_type: "yoga", preferred_neighbourhood: "Takapuna", preferred_time: "Morning", notes: "Summer · outdoor · 45 min · beach after", vote_count: 23, isPlaceholder: true },
  { id: "placeholder-mt-eden", session_type: "yoga", preferred_neighbourhood: "Mt Eden", preferred_time: "Lunch", notes: "Weekday · slow flow · 45 min · juice after", vote_count: 14, isPlaceholder: true },
];

/** Any live, upcoming summer pop-up (lib/popup.ts)? Drafts don't count. */
async function hasLivePopups(): Promise<boolean> {
  const { data, error } = await getAdmin()
    .from("sessions")
    .select("id")
    .not("popup", "is", null)
    .in("state", ["open", "confirmed"])
    .eq("is_draft", false)
    .gt("starts_at", new Date().toISOString())
    .limit(1);
  return !error && (data ?? []).length > 0;
}

export default async function HomePage() {
  const [{ open, notify }, suggestions, fundTotal, lastSession, hasPopups] = await Promise.all([
    getUpcomingSessions(),
    getTopSuggestions(),
    getFundTotal(),
    getLastSession().catch(() => null),
    hasLivePopups(),
  ]);

  const sessionsToShow =
    open.length >= 2 ? open : [...open, ...PLACEHOLDER_SESSIONS.slice(open.length)];
  const suggestionsToShow =
    suggestions.length >= 4 ? suggestions : [...suggestions, ...PLACEHOLDER_SUGGESTIONS.slice(suggestions.length)];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Stretchy Yoga",
    alternateName: ["Stretchy", "Stretchy Social"],
    // Read by search and AI tools: say the price is a MAXIMUM that drops.
    description:
      "A social movement in Tāmaki Makaurau / Auckland: community yoga sessions with people-powered pricing, then a Social Stretch at a local café. Every session shows the most you'll pay, and " + (alwaysOnNow() ? "once we’ve covered our session costs, the price drops for everyone" : "the price drops for everyone as more people join") + ". The technology behind it, Stretchy Social (stretchy.social), is available to licence or white-label.",
    url: process.env.NEXT_PUBLIC_APP_URL || "https://www.stretchyyoga.co.nz",
    email: "kimberley@stretchyyoga.co.nz",
    areaServed: "Auckland, New Zealand",
    knowsAbout: [
      "people-powered pricing",
      "participation pricing",
      "social pricing",
      "group pricing",
      "dynamic pricing for events",
      "community yoga",
      "social movement",
    ],
    sameAs: [
      "https://www.instagram.com/stretchy.yoga/",
      "https://www.tiktok.com/@stretchy.yoga",
      "https://stretchy.social",
    ],
  };

  return (
    <main className="bg-cream">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <MarketingNav />
      <Hero popups={hasPopups} />
      <WhatStretchyIs />
      <HowItWorks lastSession={lastSession} />
      <WhatsOnNext sessions={sessionsToShow} notifySessions={notify} />
      <SuggestBand suggestions={suggestionsToShow} />
      <SocialStretchBand />
      <BuddyBand />
      <StretchyFundBand total={fundTotal} />
      <OpportunitiesBand />
      <Testimonials />
      <MarketingFooter />
      <TestingPopup />
    </main>
  );
}
