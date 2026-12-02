"use client";

import { useEffect, useState, Suspense } from "react";
import { alwaysOnNow } from "@/lib/alwaysOn";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import SMark from "@/components/SMark";

type Session = {
  id: string;
  title: string;
  starts_at: string;
  location_name: string;
};

function CancelledContent() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session");
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    fetch(`/api/sessions/${sessionId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Session | null) => setSession(data));
  }, [sessionId]);

  const title = session?.title ?? "Your session";
  const dateStr = session
    ? new Date(session.starts_at).toLocaleDateString("en-NZ", { timeZone: "Pacific/Auckland", weekday: "short", day: "numeric", month: "short" }).toUpperCase() + " · " +
      new Date(session.starts_at).toLocaleTimeString("en-NZ", { timeZone: "Pacific/Auckland", hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase()
    : "";

  return (
    <main className="min-h-screen bg-cream pb-20">
      <nav className="flex items-center justify-between px-4 py-4 max-w-lg mx-auto">
        <Link href="/sessions" className="text-ink"><SMark size={28} /></Link>
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-muted">
          36 hrs out · Not this time
        </p>
        <Link href="/sessions" className="text-muted hover:text-ink text-2xl font-light transition-colors leading-none" aria-label="Dismiss">×</Link>
      </nav>

      <div className="px-4 max-w-lg mx-auto">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.20em] text-muted mb-3">
          {alwaysOnNow() ? "Called off this time" : <>Didn&apos;t hit the minimum this time</>}
        </p>

        <h1 className="font-display font-bold text-ink mb-5" style={{ fontSize: "clamp(52px, 14vw, 68px)", letterSpacing: "-0.04em", lineHeight: "0.92" }}>
          Not<br />this time.
        </h1>

        <p className="text-sm text-ink leading-relaxed mb-6">
          {alwaysOnNow() ? <>Sorry, we&rsquo;ve had to call <strong>{title}</strong> off.</> : <><strong>{title}</strong> didn&rsquo;t reach its minimum, so it&rsquo;s not going ahead this time.</>}{" "}
          <strong>You pay nothing.</strong> If your bank shows a pending amount, it&rsquo;ll drop off in a few days. We&rsquo;d love to see you at the next one.
        </p>

        {/* Receipt */}
        <div className="bg-white rounded-card border-2 border-ink mb-4 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-border">
            <span className="text-sm text-ink">{title}{dateStr ? ` · ${dateStr}` : ""}</span>
            <span className="font-mono text-xs font-bold text-muted tracking-wide">CALLED OFF</span>
          </div>
          <div className="flex items-center justify-between px-4 py-3.5">
            <span className="text-sm text-muted">Charged to card</span>
            <span className="font-mono font-bold text-base" style={{ color: "#716F39" }}>$0.00</span>
          </div>
        </div>

        {/* Suggest */}
        <div className="rounded-card p-5 mb-4" style={{ backgroundColor: "#902F8A", border: "2px solid #14110F" }}>
          <p className="font-mono text-xs font-bold uppercase tracking-[0.16em] mb-2" style={{ color: "rgba(245,237,227,0.6)" }}>
            Want it to happen?
          </p>
          <h2 className="font-display font-bold mb-2" style={{ fontSize: "28px", letterSpacing: "-0.03em", color: "#F7F0E8" }}>
            Float it to the community.
          </h2>
          <p className="text-sm mb-4" style={{ color: "rgba(245,237,227,0.8)" }}>
            Add it to the suggestion list — if enough people vote, it gets picked up.
          </p>
          <Link href="/suggest" className="block text-center font-semibold rounded-pill py-3.5 transition-all hover:brightness-110 active:scale-[0.98]" style={{ backgroundColor: "#F7F0E8", color: "#14110F", fontSize: "15px" }}>
            + Add to suggestions
          </Link>
        </div>

        <Link href="/sessions" className="block text-center font-semibold rounded-pill py-4 transition-all" style={{ backgroundColor: "#14110F", color: "#F7F0E8", fontSize: "15px" }}>
          See what&rsquo;s next
        </Link>
      </div>
    </main>
  );
}

export default function CancelledPage() {
  return <Suspense><CancelledContent /></Suspense>;
}
