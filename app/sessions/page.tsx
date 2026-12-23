// Server component — fetches sessions at request time, no loading state
import { popupOf } from "@/lib/popup";
import type { Metadata } from "next";
import { alwaysOnNow } from "@/lib/alwaysOn";
import { createClient } from "@supabase/supabase-js";
import SessionsClient from "./SessionsClient";

// Holds counts (and therefore price) change continuously — without this, Next
// can serve a cached snapshot of this page instead of querying fresh each time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "What's on — Stretchy",
  description: "Community yoga, pilates and movement sessions across Auckland. Hold your place" + (alwaysOnNow() ? ". Once we’ve covered our session costs, the price drops for everyone." : ", and the price drops as more people join.") + "",
  openGraph: {
    title: "What's on — Stretchy",
    description: "Community yoga, pilates and movement sessions across Auckland. Hold your place" + (alwaysOnNow() ? ". Once we’ve covered our session costs, the price drops for everyone." : ", and the price drops as more people join.") + "",
  },
};

type DBSession = {
  id: string;
  title: string;
  movement_type: string;
  starts_at: string;
  duration_mins: number;
  location_name: string;
  location_address: string;
  cost_base: number;
  revenue_target: number;
  min_attendees: number;
  max_attendees: number;
  current_holds: number;
  state: string;
  social_stretch_venue: string | null;
  description: string | null;
  teacher_name: string | null;
};

async function getSessions(): Promise<DBSession[]> {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    // Always read live numbers — never a cached copy of the holds count.
    { global: { fetch: (url, options) => fetch(url, { ...options, cache: "no-store" }) } }
  );

  const { data: sessions } = await supabase
    .from("sessions")
    .select("id, title, movement_type, starts_at, duration_mins, location_name, location_address, cost_base, revenue_target, min_attendees, max_attendees, state, social_stretch_venue, description, hosts!host_id ( name, email )")
    .in("state", ["open", "confirmed"])
    .eq("is_draft", false)
    .gt("starts_at", new Date().toISOString())
    .order("starts_at", { ascending: true });

  if (!sessions) return [];

  // Count active holds per session — sum quantity, not row count, since one
  // hold row can now represent more than one spot.
  const sessionIds = sessions.map(s => s.id);
  const { data: holds } = await supabase
    .from("holds")
    .select("session_id, quantity")
    .in("session_id", sessionIds)
    .eq("state", "active");

  // Pop-up · set price settings (lib/popup.ts), read separately so the list
  // still loads if that column hasn't been added yet.
  const { data: pops, error: popErr } = await supabase.from("sessions").select("id, popup").in("id", sessionIds).not("popup", "is", null);
  const popupById = new Map<string, unknown>(popErr ? [] : (pops ?? []).map((r) => [r.id as string, r.popup]));

  const holdCounts: Record<string, number> = {};
  (holds ?? []).forEach(h => {
    holdCounts[h.session_id] = (holdCounts[h.session_id] ?? 0) + (h.quantity ?? 1);
  });

  return sessions.map(({ hosts, ...s }) => {
    const host = hosts as unknown as { name: string | null; email: string | null } | null;
    return {
      ...s,
      current_holds: holdCounts[s.id] ?? 0,
      popup: popupById.get(s.id) ?? null,
      // Unassigned sessions sit on the HQ placeholder host — don't show that as the teacher.
      teacher_name: host?.email?.toLowerCase() === "kimberley@stretchyyoga.co.nz" ? null : host?.name?.trim() || null,
    };
  });
}

export default async function SessionsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const [sessions, { show }] = await Promise.all([getSessions(), searchParams]);
  // "See summer pop-ups" on the home page: just the pop-ups, if any are on.
  const pops = sessions.filter((s) => popupOf(s));
  if (show === "popups" && pops.length) return <SessionsClient sessions={pops} popupsOnly />;
  return <SessionsClient sessions={sessions} />;
}
