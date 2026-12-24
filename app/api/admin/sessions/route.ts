import { NextRequest, NextResponse } from "next/server";
import { keepPaid } from "@/lib/costLinePaid";
import { sendAttendeeBatch } from "@/lib/stretchy-email";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { Resend } from "resend";
import { requireAdmin } from "@/lib/adminAuth";
import { notifyHostScheduled, notifyHostCancelled } from "@/lib/notifyHostScheduled";
import { sendVenueHolds, notifyVenues } from "@/lib/notifyVenue";
import { movementLabel } from "@/lib/sessionEmailContext";
import { callOffShouts } from "@/lib/shoutCancel";

// Create inside each request handler so env vars are always available at runtime
function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { global: { fetch: (url, options) => fetch(url, { ...options, cache: "no-store" }) } }
  );
}
function getStripe() {
  return new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: "2024-04-10" });
}

const KIMBERLEY_EMAIL = "kimberley@stretchyyoga.co.nz";
const KIMBERLEY_NAME  = "Kimberley Torrie";

// Get or create Kimberley's host record so sessions can reference it
async function getOrCreateHostId(): Promise<string> {
  const supabase = getSupabase();

  const { data: existing } = await supabase
    .from("hosts")
    .select("id")
    .eq("email", KIMBERLEY_EMAIL)
    .single();

  if (existing) return existing.id;

  const { data: created, error } = await supabase
    .from("hosts")
    .insert({
      name: KIMBERLEY_NAME,
      email: KIMBERLEY_EMAIL,
      neighbourhood: "Auckland",
      practice_types: ["yoga"],
      vetting_status: "approved",
    })
    .select("id")
    .single();

  if (error) throw new Error(`Could not create host: ${error.message}`);
  return created.id;
}

// GET /api/admin/sessions — list all sessions, or a single session by ?id=
// Save the two venue contact emails. Only touches a field that was actually
// sent, and never throws: before the migration is run this quietly does nothing.
async function saveVenueContacts(
  supabase: ReturnType<typeof getSupabase>,
  id: string,
  c: { venue_email?: unknown; social_venue_email?: unknown }
) {
  const clean = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().toLowerCase() : null);
  const fields: Record<string, string | null> = {};
  if (c.venue_email !== undefined) fields.venue_email = clean(c.venue_email);
  if (c.social_venue_email !== undefined) fields.social_venue_email = clean(c.social_venue_email);
  if (Object.keys(fields).length === 0) return;
  const { error } = await supabase.from("sessions").update(fields).eq("id", id);
  if (error) console.error("Venue contact save skipped:", error.message);
}

// Save a session's pop-up · set price setting (lib/popup.ts). Only touches it
// when it was sent (an object to set, null to make it a usual session again).
// Never throws: before the migration is run this quietly does nothing.
const POPUP_TEXT_KEYS = ["drink", "photo", "headline", "intro", "venueShort"] as const;
function cleanPopup(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const price = Number(r.price);
  if (!(price > 0)) return null;
  const out: Record<string, unknown> = { price: Math.round(price * 100) / 100 };
  const hours = Number(r.freeCancelHours);
  if (hours > 0 && hours <= 72) out.freeCancelHours = Math.round(hours);
  for (const k of POPUP_TEXT_KEYS) {
    const t = typeof r[k] === "string" ? (r[k] as string).trim() : "";
    if (t) out[k] = t.slice(0, k === "intro" ? 600 : 200);
  }
  if (r.outdoors) out.outdoors = true;
  const each = Number(r.perPerson);
  if (each > 0) out.perPerson = Math.round(each * 100) / 100; // what the venue gets per ticket (HQ only)
  return out;
}
async function savePopup(supabase: ReturnType<typeof getSupabase>, id: string, popup: unknown) {
  if (popup === undefined) return;
  const { error } = await supabase.from("sessions").update({ popup: cleanPopup(popup) }).eq("id", id);
  if (error) console.error("Pop-up save skipped:", error.message);
}

export async function GET(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;

  const supabase = getSupabase();
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  let query = supabase
    .from("sessions")
    .select(`
      id, title, description, movement_type, starts_at, ends_at, duration_mins,
      location_name, location_address, getting_there,
      cost_base, revenue_target, currency, min_attendees, max_attendees, state, created_at,
      social_stretch_venue, social_stretch_note, venue_instagram, social_venue_instagram, what_to_bring, cost_lines, host_paid_at,
      host_id, gem_host_id, is_repeat, repeat_frequency, is_draft
    `)
    .order("starts_at", { ascending: true });

  if (id) query = query.eq("id", id);

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Places booked on each session — sum quantity, not row count, since one
  // hold row can represent more than one place. Held ("active") AND paid
  // ("charged") both count, so a session keeps its numbers once it's run and
  // HQ can track attendance week to week. Also: how many were checked in.
  const sessionIds = (data || []).map((s) => s.id);
  const holdCounts: Record<string, number> = {};
  const checkedIn: Record<string, number> = {};
  if (sessionIds.length > 0) {
    const { data: holds } = await supabase
      .from("holds")
      .select("session_id, quantity, checked_in_at")
      .in("session_id", sessionIds)
      .in("state", ["active", "charged"]);

    (holds || []).forEach((h) => {
      holdCounts[h.session_id] = (holdCounts[h.session_id] || 0) + (h.quantity ?? 1);
      if (h.checked_in_at) checkedIn[h.session_id] = (checkedIn[h.session_id] || 0) + (h.quantity ?? 1);
    });
  }

  // "Bring with you" lines. Read separately so a missing column (migration not
  // run yet) can't break the whole list.
  const bring: Record<string, { bring_title: string | null; bring_note: string | null }> = {};
  if (sessionIds.length > 0) {
    const { data: rows } = await supabase.from("sessions").select("id, bring_title, bring_note").in("id", sessionIds);
    (rows || []).forEach((r: { id: string; bring_title: string | null; bring_note: string | null }) => {
      bring[r.id] = { bring_title: r.bring_title, bring_note: r.bring_note };
    });
  }

  // Which sessions HQ has pressed "Keep alive" on. Read separately so a missing
  // keep_alive_at column (migration not run yet) can't break the whole list.
  const keptAlive: Record<string, string> = {};
  if (sessionIds.length > 0) {
    const { data: kept } = await supabase
      .from("sessions")
      .select("id, keep_alive_at")
      .in("id", sessionIds)
      .not("keep_alive_at", "is", null);
    (kept || []).forEach((k: { id: string; keep_alive_at: string | null }) => {
      if (k.keep_alive_at) keptAlive[k.id] = k.keep_alive_at;
    });
  }

  // Venue contact emails. Read separately, like the others, so a missing
  // column (migration not run yet) can't break the whole list.
  const venueContacts: Record<string, { venue_email: string | null; social_venue_email: string | null }> = {};
  if (sessionIds.length > 0) {
    const { data: rows } = await supabase.from("sessions").select("id, venue_email, social_venue_email").in("id", sessionIds);
    (rows || []).forEach((r: { id: string; venue_email: string | null; social_venue_email: string | null }) => {
      venueContacts[r.id] = { venue_email: r.venue_email, social_venue_email: r.social_venue_email };
    });
  }

  // Pop-up · set price settings. Read separately, like the others.
  const popups: Record<string, unknown> = {};
  if (sessionIds.length > 0) {
    const { data: rows, error: popErr } = await supabase.from("sessions").select("id, popup").in("id", sessionIds).not("popup", "is", null);
    if (!popErr) (rows || []).forEach((r: { id: string; popup: unknown }) => { popups[r.id] = r.popup; });
  }

  // Weather call, names list and waitlist (pop-ups). Read separately, like the others.
  const popupOps: Record<string, { weather_call: unknown; names_sent_at: string | null }> = {};
  const waiting: Record<string, number> = {};
  const popupIds = Object.keys(popups);
  if (popupIds.length > 0) {
    const [ops, wl] = await Promise.all([
      supabase.from("sessions").select("id, weather_call, names_sent_at").in("id", popupIds),
      supabase.from("session_waitlist").select("session_id").in("session_id", popupIds),
    ]);
    (ops.data || []).forEach((r: { id: string; weather_call: unknown; names_sent_at: string | null }) => { popupOps[r.id] = r; });
    (wl.data || []).forEach((r: { session_id: string }) => { waiting[r.session_id] = (waiting[r.session_id] || 0) + 1; });
  }

  const sessions = (data || []).map((s) => ({
    ...s,
    weather_call: popupOps[s.id]?.weather_call ?? null,
    names_sent_at: popupOps[s.id]?.names_sent_at ?? null,
    waitlist_count: waiting[s.id] || 0,
    popup: popups[s.id] ?? null,
    venue_email: venueContacts[s.id]?.venue_email ?? null,
    social_venue_email: venueContacts[s.id]?.social_venue_email ?? null,
    current_holds: holdCounts[s.id] || 0,
    checked_in: checkedIn[s.id] || 0,
    keep_alive_at: keptAlive[s.id] ?? null,
    bring_title: bring[s.id]?.bring_title ?? null,
    bring_note: bring[s.id]?.bring_note ?? null,
  }));

  return NextResponse.json(sessions);
}

// POST /api/admin/sessions — create a new session
export async function POST(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;

  const supabase = getSupabase();
  const body = await request.json();

  const {
    title,
    description,
    movement_type,
    starts_at,
    duration_mins,
    location_name,
    location_address,
    getting_there,
    bring_title,
    bring_note,
    revenue_target,
    currency,
    min_attendees,
    max_attendees,
    social_stretch_venue,
    social_stretch_note,
    venue_instagram,
    social_venue_instagram,
    venue_email,
    social_venue_email,
    what_to_bring,
    cost_lines,
    host_id: hostIdInput,
    gem_host_id,
    is_draft,
    is_repeat,
    repeat_frequency,
    popup,
  } = body;

  if (!title || !starts_at || !location_name || !revenue_target || !min_attendees || !max_attendees) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  // cost_lines: [{ role: "Teacher"|"Venue"|"GEM"|"Charity"|custom, name: string, amount: number }]
  const costLines: { role: string; name: string; amount: number }[] = Array.isArray(cost_lines) ? cost_lines : [];
  const cost_base = costLines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);

  const realHostAssigned = !!hostIdInput;
  const host_id = hostIdInput || (await getOrCreateHostId());

  const startsDate = new Date(starts_at);
  const endsDate = new Date(startsDate.getTime() + (duration_mins || 60) * 60 * 1000);

  const newSession = {
      host_id,
      gem_host_id: gem_host_id || null,
      title,
      description: description || null,
      movement_type: movement_type || "yoga",
      starts_at,
      ends_at: endsDate.toISOString(),
      duration_mins: duration_mins || 60,
      location_name,
      location_address: location_address || "",
      getting_there: getting_there || null,
      cost_base,
      cost_lines: costLines,
      revenue_target: Number(revenue_target),
      currency: currency || "NZD",
      min_attendees: Number(min_attendees),
      max_attendees: Number(max_attendees),
      social_stretch_venue: social_stretch_venue || null,
      social_stretch_note: social_stretch_note || null,
      venue_instagram: venue_instagram || null,
      social_venue_instagram: social_venue_instagram || null,
      what_to_bring: what_to_bring || [],
      state: "open",
      is_draft: !!is_draft,
      is_repeat: !!is_repeat,
      repeat_frequency: is_repeat ? repeat_frequency || null : null,
    };
  const bringFields = { bring_title: (bring_title ?? "").trim() || null, bring_note: (bring_note ?? "").trim() || null };

  let { data, error } = await supabase.from("sessions").insert({ ...newSession, ...bringFields }).select("id").single();
  // The "Bring with you" columns may not exist yet (migration not run) — the
  // session must still save without them.
  if (error && /bring_(title|note)/.test(error.message)) {
    ({ data, error } = await supabase.from("sessions").insert(newSession).select("id").single());
  }

  if (error || !data) {
    console.error("Create session error:", error);
    return NextResponse.json({ error: error?.message ?? "Could not create the session." }, { status: 500 });
  }

  // Pop-up setting first, so the price and the venue's hold are right.
  await savePopup(supabase, data.id, popup);
  // Venue contacts are saved on their own (the columns may not exist yet), then
  // each venue that has one gets its calendar hold. Drafts stay quiet.
  await saveVenueContacts(supabase, data.id, { venue_email, social_venue_email });
  await sendVenueHolds(supabase, data.id);

  const sessionForNotify = {
    id: data.id,
    title,
    startsAt: starts_at,
    endsAt: endsDate.toISOString(),
    locationName: location_name,
    locationAddress: location_address,
    style: movementLabel(movement_type),
    socialStretchVenue: social_stretch_venue || null,
    venueHandle: venue_instagram || null,
    socialVenueHandle: social_venue_instagram || null,
  };
  if (realHostAssigned) {
    await notifyHostScheduled({ hostId: host_id, role: "teacher", session: sessionForNotify }).catch((e) => console.error("Teacher notify error:", e));
  }
  if (gem_host_id) {
    await notifyHostScheduled({ hostId: gem_host_id, role: "gem", session: sessionForNotify }).catch((e) => console.error("GEM notify error:", e));
  }

  return NextResponse.json({ id: data.id }, { status: 201 });
}

// PATCH /api/admin/sessions — update session state or details
export async function PATCH(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;

  const supabase = getSupabase();
  const body = await request.json();
  const { id, venue_email, social_venue_email, popup, ...updates } = body;

  if (!id) return NextResponse.json({ error: "Missing session id" }, { status: 400 });
  if (Array.isArray(updates.cost_lines)) {
    const { data: prev } = await supabase.from("sessions").select("cost_lines").eq("id", id).single();
    updates.cost_lines = keepPaid(updates.cost_lines, Array.isArray(prev?.cost_lines) ? prev.cost_lines : []);
  }
  // Saved on their own, so a missing column can never fail the whole edit.
  await saveVenueContacts(supabase, id, { venue_email, social_venue_email });
  await savePopup(supabase, id, popup);
  if (Object.keys(updates).length === 0) {
    await sendVenueHolds(supabase, id);
    return NextResponse.json({ ok: true });
  }

  const { data: before } = await supabase.from("sessions").select("host_id, gem_host_id").eq("id", id).single();

  const afterCols = "title, starts_at, ends_at, location_name, location_address, movement_type, social_stretch_venue, venue_instagram, social_venue_instagram, host_id, gem_host_id, is_draft, state";
  let { data: after, error } = await supabase.from("sessions").update(updates).eq("id", id).select(afterCols).single();
  // The "Bring with you" columns may not exist yet (migration not run) — save
  // everything else rather than failing the whole edit.
  if (error && /bring_(title|note)/.test(error.message)) {
    const { bring_title: _t, bring_note: _n, ...withoutBring } = updates as Record<string, unknown>;
    void _t; void _n;
    ({ data: after, error } = await supabase.from("sessions").update(withoutBring).eq("id", id).select(afterCols).single());
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // A venue contact that's new (or changed), or a draft that's just gone live,
  // gets its calendar hold now. Already-invited contacts aren't sent it again.
  await sendVenueHolds(supabase, id);

  // Someone newly put on a live session (e.g. "GEM to come" → a named GEM)
  // gets the same "you're scheduled" email as on create. Drafts stay quiet.
  if (after && before && !after.is_draft && after.state !== "cancelled") {
    const sessionForNotify = {
      id,
      title: after.title,
      startsAt: after.starts_at,
      endsAt: after.ends_at,
      locationName: after.location_name,
      locationAddress: after.location_address,
      style: movementLabel(after.movement_type),
      socialStretchVenue: after.social_stretch_venue || null,
      venueHandle: after.venue_instagram || null,
      socialVenueHandle: after.social_venue_instagram || null,
    };
    if (after.gem_host_id && after.gem_host_id !== before.gem_host_id) {
      await notifyHostScheduled({ hostId: after.gem_host_id, role: "gem", session: sessionForNotify }).catch((e) => console.error("GEM notify error:", e));
    }
    // Only when a real teacher was picked — never the HQ placeholder host.
    if (updates.host_id && after.host_id !== before.host_id) {
      await notifyHostScheduled({ hostId: after.host_id, role: "teacher", session: sessionForNotify }).catch((e) => console.error("Teacher notify error:", e));
    }
  }

  return NextResponse.json({ ok: true });
}

// DELETE /api/admin/sessions — cancel a session: release every active hold's
// Stripe authorization, mark those holds released, and email attendees —
// previously this only flipped the session's own state and left holders'
// cards authorized and never told, so cancelling here fixed nothing for them.
export async function DELETE(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;

  const supabase = getSupabase();
  const stripe = getStripe();
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const { data: session } = await supabase
    .from("sessions")
    .select("id, title, starts_at, location_name, host_id, gem_host_id, state")
    .eq("id", id)
    .single();

  if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  // Hard delete (permanent). Only allowed for sessions that are already past or
  // cancelled — never an upcoming live one — so this can't nuke an active session
  // by accident. Removes the session and its holds + interest rows.
  if (searchParams.get("hard") === "true") {
    const isPast = new Date(session.starts_at).getTime() < Date.now();
    if (!isPast && session.state !== "cancelled") {
      return NextResponse.json(
        { error: "Only past or cancelled sessions can be permanently deleted. Cancel it first." },
        { status: 400 }
      );
    }
    // Booking history is kept for Insights (year on year, retention) and the
    // money records: a session anyone ever booked can't be deleted. Cancelling
    // it is enough; it's hidden from customers.
    const { count: bookings } = await supabase.from("holds").select("id", { count: "exact", head: true }).eq("session_id", id);
    if ((bookings ?? 0) > 0) {
      return NextResponse.json(
        { error: "People booked this session, so it's kept for your records and Insights. It can't be permanently deleted.", kept: true },
        { status: 400 }
      );
    }
    // Release any still-active card authorisations before deleting the holds.
    const { data: activeHolds } = await supabase
      .from("holds").select("stripe_pi_id").eq("session_id", id).eq("state", "active");
    for (const h of activeHolds ?? []) {
      if (h.stripe_pi_id) {
        try { await stripe.paymentIntents.cancel(h.stripe_pi_id); } catch (e) { console.error("PI cancel on hard-delete:", e); }
      }
    }
    await supabase.from("holds").delete().eq("session_id", id);
    await supabase.from("session_interest").delete().eq("session_id", id);
    const { error: delErr } = await supabase.from("sessions").delete().eq("id", id);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });
    return NextResponse.json({ ok: true, deleted: true });
  }

  const { data: holds } = await supabase
    .from("holds")
    .select("id, user_id, stripe_pi_id, quantity")
    .eq("session_id", id)
    .eq("state", "active");

  // Release every authorization before touching the session/holds rows, so a
  // Stripe failure can't leave the session cancelled with money still held.
  for (const hold of holds ?? []) {
    if (hold.stripe_pi_id) {
      try {
        await stripe.paymentIntents.cancel(hold.stripe_pi_id);
      } catch (e) {
        console.error(`Failed to cancel PI ${hold.stripe_pi_id} for hold ${hold.id}:`, e);
      }
    }
  }

  await supabase.from("holds").update({ state: "released" }).eq("session_id", id).eq("state", "active");

  const { error } = await supabase
    .from("sessions")
    .update({ state: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Shouted places: each giver chooses re-book or refund (SOCIAL_BOOKING_BRIEF.md 4).
  await callOffShouts(supabase, id).catch((e) => console.error("Call off shouts error:", e));

  // Notify the assigned teacher/GEM too — skip the auto-provisioned Kimberley
  // placeholder host (unassigned sessions default to her record), same
  // distinction the create-session route already makes for "scheduled" emails.
  const sessionForNotify = { title: session.title, startsAt: session.starts_at, locationName: session.location_name };
  if (session.host_id) {
    const { data: teacherHost } = await supabase.from("hosts").select("email").eq("id", session.host_id).single();
    if (teacherHost?.email !== KIMBERLEY_EMAIL) {
      await notifyHostCancelled({ hostId: session.host_id, role: "teacher", session: sessionForNotify }).catch((e) => console.error("Teacher cancel-notify error:", e));
    }
  }
  await notifyVenues(supabase, session.id, "cancelled");
  if (session.gem_host_id) {
    await notifyHostCancelled({ hostId: session.gem_host_id, role: "gem", session: sessionForNotify }).catch((e) => console.error("GEM cancel-notify error:", e));
  }

  // Email every affected attendee — fire and forget, don't block the response.
  if ((holds ?? []).length > 0 && process.env.RESEND_API_KEY) {
    // An unclaimed shout has no person yet (its giver is emailed by callOffShouts).
    const userIds = Array.from(new Set((holds ?? []).map((h) => h.user_id).filter(Boolean)));
    const { data: attendees } = await supabase
      .from("attendees")
      .select("auth_user_id, name, email")
      .in("auth_user_id", userIds);

    // The same "Not this time" email as a session that missed its minimum, with
    // the reason swapped: this one was called off by HQ. One Resend batch.
    await sendAttendeeBatch(
      (attendees ?? []).filter((a) => a.email).map((a) => ({
        type: "session_cancelled" as const,
        payload: {
          to: a.email as string,
          name: a.name?.split(" ")[0] ?? "there",
          sessionTitle: session.title,
          date: "",
          venue: session.location_name ?? undefined,
          sessionId: id,
          calledOffByHQ: true,
        },
        bcc: "kimberley@stretchyyoga.co.nz",
      }))
    );
  }

  return NextResponse.json({ ok: true, releasedHolds: (holds ?? []).length });
}
