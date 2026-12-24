"use client";

import { alwaysOn } from "@/lib/alwaysOn";
import { useState, useEffect, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import SMark from "@/components/SMark";
import HoldModal from "@/components/HoldModal";
import { SHOUT_LIVE, shoutPath } from "@/lib/shoutWords";
import SessionView, { sessionStatus } from "@/components/sessions/SessionView";
import PopupSessionView from "@/components/sessions/PopupSessionView";
import { popupOf, canCancelFree } from "@/lib/popup";
import { createClient } from "@/lib/supabase/client";

type Session = {
  id: string;
  title: string;
  description: string | null;
  movement_type: string;
  starts_at: string;
  ends_at: string;
  duration_mins: number;
  location_name: string;
  location_address: string;
  getting_there: string | null;
  cost_base: number;
  revenue_target: number;
  min_attendees: number;
  max_attendees: number;
  current_holds: number;
  state: string;
  social_stretch_venue: string | null;
  social_stretch_note: string | null;
  what_to_bring: string[] | null;
  my_hold_quantity?: number;
  im_interested?: boolean;
  on_waitlist?: boolean;
  teacherName?: string | null;
  teacherStyle?: string | null;
  gemName?: string | null;
  teacherHandle?: string | null;
  gemHandle?: string | null;
  venueHandle?: string | null;
  socialVenueHandle?: string | null;
  popup?: unknown;
};

export default function SessionDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [holding, setHolding] = useState(false);
  const [held, setHeld] = useState(false);
  const [showHoldModal, setShowHoldModal] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [interested, setInterested] = useState(false);
  const [interestBusy, setInterestBusy] = useState(false);
  const didInitInterest = useRef(false);
  // Waitlist for a full pop-up (lib/waitlist.ts). null = go by what the server says.
  const [waiting, setWaiting] = useState<boolean | null>(null);
  const [waitBusy, setWaitBusy] = useState(false);
  const [waitError, setWaitError] = useState<string | null>(null);
  const [fromWaitlistEmail, setFromWaitlistEmail] = useState(false);
  useEffect(() => { setFromWaitlistEmail(new URLSearchParams(window.location.search).get("waitlist") === "1"); }, []);

  useEffect(() => {
    const supabase = createClient();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setAccessToken(session?.access_token ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  // A ref, not a dependency — Supabase fires onAuthStateChange periodically
  // (token refresh, tab focus) even when the user hasn't actually changed;
  // depending on accessToken directly tore down and rebuilt the poll timer
  // on every one of those, and re-triggered the full loading spinner.
  const accessTokenRef = useRef<string | null>(null);
  accessTokenRef.current = accessToken;

  useEffect(() => {
    if (!params.id) return;

    let cancelled = false;
    function loadSession(showLoading: boolean) {
      if (showLoading) setLoading(true);
      fetch(`/api/sessions/${params.id}`, {
        cache: "no-store",
        headers: accessTokenRef.current ? { Authorization: `Bearer ${accessTokenRef.current}` } : {},
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: Session | null) => {
          if (cancelled) return;
          setSession(data);
          setLoading(false);
        })
        .catch(() => { if (!cancelled) setLoading(false); });
    }

    loadSession(true);
    // Price and spots-to-go depend on live hold counts — keep this in sync
    // while someone's actually looking at the page, not just on next visit.
    const interval = setInterval(() => loadSession(false), 15000);

    // Coming back to this tab/page shouldn't wait out the rest of the 15s
    // window — and a page restored from the browser's back-forward cache
    // (common on mobile Safari) doesn't re-run effects at all otherwise,
    // so without this it can sit frozen on whatever it showed when the
    // visitor navigated away.
    function refreshOnReturn() {
      if (document.visibilityState === "visible") loadSession(false);
    }
    document.addEventListener("visibilitychange", refreshOnReturn);
    window.addEventListener("pageshow", refreshOnReturn);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshOnReturn);
      window.removeEventListener("pageshow", refreshOnReturn);
    };
  }, [params.id]);

  // Seed the "interested" toggle from the server once the session loads. Only
  // once, so a background refetch can't clobber a tap the visitor just made.
  useEffect(() => {
    if (session && !didInitInterest.current) {
      setInterested(!!session.im_interested);
      didInitInterest.current = true;
    }
  }, [session]);

  function handleHold() {
    if (!accessToken) {
      router.push(`/login?next=/sessions/${params.id}`);
      return;
    }
    setShowHoldModal(true);
  }

  async function toggleInterest() {
    if (!accessToken) {
      router.push(`/login?next=/sessions/${params.id}`);
      return;
    }
    if (interestBusy) return;
    const next = !interested;
    setInterested(next);
    setInterestBusy(true);
    try {
      const res = await fetch(`/api/sessions/${params.id}/interest`, {
        method: next ? "POST" : "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) setInterested(!next);
    } catch {
      setInterested(!next);
    }
    setInterestBusy(false);
  }

  async function toggleWaitlist(join: boolean) {
    if (!accessToken) {
      router.push(`/login?next=/sessions/${params.id}`);
      return;
    }
    if (waitBusy) return;
    setWaitBusy(true);
    setWaitError(null);
    try {
      const res = await fetch(`/api/sessions/${params.id}/waitlist`, {
        method: join ? "POST" : "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setWaiting(join);
      else setWaitError(data.error ?? "That didn’t work. Please try again.");
    } catch {
      setWaitError("That didn’t work. Please try again.");
    }
    setWaitBusy(false);
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-cream flex items-center justify-center">
        <p className="font-mono text-xs text-muted">LOADING…</p>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-cream px-6 pt-6">
        <Link href="/sessions" className="font-mono text-xs font-bold uppercase tracking-widest text-muted">← Back</Link>
        <p className="mt-10 text-center text-muted text-sm">Session not found.</p>
      </main>
    );
  }

  if (session.state === "cancelled") {
    return (
      <main className="min-h-screen bg-cream flex flex-col items-center justify-center px-6 text-center">
        <p className="text-4xl mb-4">😔</p>
        <h1 className="font-display font-bold text-ink mb-2" style={{ fontSize: "36px", letterSpacing: "-0.03em" }}>
          This one&rsquo;s not going ahead.
        </h1>
        <p className="text-sm text-muted leading-relaxed mb-8">{session.title} has been called off. If you were holding a place, you pay nothing, and you&rsquo;ll have had an email.</p>
        <Link href="/sessions" className="font-semibold text-cream rounded-pill px-8 py-4 transition-all" style={{ backgroundColor: "#14110F", fontSize: "15px" }}>
          Browse other sessions →
        </Link>
      </main>
    );
  }

  const s = session;
  const { joiningClosed, full } = sessionStatus(s);
  const myPlaces = s.my_hold_quantity ?? 0;
  const onWaitlist = waiting ?? !!s.on_waitlist;

  const action = (
    <>
          {myPlaces > 0 ? (
            <Link
              href={`/hold/${params.id}`}
              className="block w-full text-center rounded-pill py-[13px] px-[18px] font-bold text-[15px]"
              style={{ background: "#716F39", color: "#F7F0E8" }}
            >
              {myPlaces === 1 ? "Your place is held" : `Your ${myPlaces} places are held`} · Manage my booking
            </Link>
          ) : full && popupOf(s) && !joiningClosed ? (
            // A full pop-up: join the waitlist, and hear if a place opens up.
            <div className="flex flex-col gap-2">
              {onWaitlist ? (
                <p className="m-0 w-full text-center rounded-pill py-[13px] px-[18px] font-bold text-[15px]" style={{ background: "#716F39", color: "#F7F0E8" }}>
                  You&rsquo;re on the waitlist ✓
                </p>
              ) : (
                <button
                  onClick={() => toggleWaitlist(true)}
                  disabled={waitBusy}
                  className="block w-full rounded-pill py-[13px] px-[18px] font-bold text-[15px] disabled:opacity-60"
                  style={{ background: "#14110F", color: "#F7F0E8" }}
                >
                  {waitBusy ? "One sec…" : "Join the waitlist"}
                </button>
              )}
              <p className="m-0 text-[13px] text-ink/70 text-center">
                {onWaitlist ? (
                  <>
                    {fromWaitlistEmail
                      ? "Someone just beat you to it. You’re still on the waitlist, and we’ll email you if another place opens up."
                      : "We’ll email you if a place opens up. First to hold it gets it."}{" "}
                    <button type="button" onClick={() => toggleWaitlist(false)} disabled={waitBusy} className="font-bold underline">Leave the waitlist</button>
                  </>
                ) : (
                  "It’s full right now. Join the waitlist and we’ll email you if a place opens up."
                )}
              </p>
              {waitError && <p className="m-0 text-[13px] text-center font-bold text-ink" role="alert">{waitError}</p>}
            </div>
          ) : full ? (
            // Every place taken: no walk-ins either.
            <div className="flex flex-col gap-2">
              <p className="m-0 w-full text-center rounded-pill py-[13px] px-[18px] font-bold text-[15px] border-2 border-ink/40 text-ink/60">
                This one&rsquo;s full
              </p>
              <p className="m-0 text-[13px] text-ink/70 text-center">
                This session is at capacity. We hope to see you at a future Stretchy instead.{" "}
                <Link href="/sessions" className="font-bold underline">See what&rsquo;s on</Link>
              </p>
            </div>
          ) : joiningClosed ? (
            // Joining closes 30 mins out, but there's still room: walk-ins welcome.
            <div className="flex flex-col gap-2">
              <p className="m-0 w-full text-center rounded-pill py-[13px] px-[18px] font-bold text-[15px] border-2 border-ink/40 text-ink/60">
                Joining has closed for this one
              </p>
              <p className="m-0 text-[13px] text-ink/70 text-center">
                <strong className="text-ink">Joining closed? Just turn up and say kia ora.</strong> Speak to the Good Energy Manager at the door, or email{" "}
                <a href="mailto:kimberley@stretchyyoga.co.nz" className="font-bold underline">kimberley@stretchyyoga.co.nz</a> and we&rsquo;ll sort payment after the fact.
              </p>
            </div>
          ) : !accessToken ? (
            <Link
              href={`/login?next=/sessions/${params.id}`}
              className="block w-full text-center rounded-pill py-[13px] px-[18px] font-bold text-[15px]"
              style={{ background: "#14110F", color: "#F7F0E8" }}
            >
              Hold my place
            </Link>
          ) : (
            <button
              onClick={handleHold}
              disabled={holding || held}
              className="block w-full rounded-pill py-[13px] px-[18px] font-bold text-[15px] disabled:opacity-60"
              style={{ background: "#14110F", color: "#F7F0E8" }}
            >
              {holding ? "Holding your place…" : held ? "Held ✓" : "Hold my place"}
            </button>
          )}
          {/* Shout a mate: anyone can pay for a place for someone else. */}
          {SHOUT_LIVE && !full && !joiningClosed && (
            <Link
              href={accessToken ? shoutPath(params.id) : `/login?next=${shoutPath(params.id)}`}
              className="block w-full text-center rounded-pill py-[11px] px-[18px] font-bold text-[15px] border-2 border-ink text-ink mt-2"
            >
              Shout someone a place
            </Link>
          )}
    </>
  );

  return (
    <main className="min-h-screen bg-cream pb-16 max-w-lg mx-auto">
      <nav className="flex items-center justify-between px-[18px] py-4">
        <Link href="/sessions" className="text-ink" aria-label="Back to What's on"><SMark size={28} /></Link>
        <button
          onClick={toggleInterest}
          disabled={interestBusy}
          aria-pressed={interested}
          title={interested ? "You're interested — tap to remove" : "I'm interested — tell me about this one"}
          className="w-10 h-10 rounded-full border-2 flex items-center justify-center text-base transition-colors"
          style={interested
            ? { background: "#902F8A", color: "#F7F0E8", borderColor: "#902F8A" }
            : { borderColor: "#14110F", color: "#14110F", background: "transparent" }}
        >
          {interested ? "♥" : "♡"}
        </button>
      </nav>

      {popupOf(s) ? <PopupSessionView s={s} action={action} /> : <SessionView s={s} action={action} />}

      {showHoldModal && session && accessToken && (
        <HoldModal
          sessionId={session.id}
          sessionTitle={session.title}
          accessToken={accessToken}
          late={popupOf(session) ? !canCancelFree(session) : !sessionStatus(session).before36}
          ao={alwaysOn(session.starts_at)}
          popup={popupOf(session)}
          onClose={() => setShowHoldModal(false)}
        />
      )}
    </main>
  );
}
