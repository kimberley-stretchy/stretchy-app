"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import SMark from "@/components/SMark";

// "Leave the waitlist" from an email (lib/waitlist.ts).
export default function LeaveWaitlistPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<"ask" | "busy" | "done" | "error">("ask");

  async function leave() {
    setState("busy");
    const res = await fetch("/api/waitlist/leave", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => null);
    setState(res?.ok ? "done" : "error");
  }

  return (
    <main className="min-h-screen bg-cream max-w-lg mx-auto px-[18px] pb-16">
      <nav className="py-4"><Link href="/sessions" className="inline-block text-ink" aria-label="Back to What's on"><SMark size={28} /></Link></nav>
      <h1 className="font-display font-bold text-ink m-0 mb-3 uppercase" style={{ fontSize: "clamp(30px, 8.5vw, 40px)", lineHeight: 0.95 }}>
        {state === "done" ? "You’re off the waitlist." : "Leave the waitlist?"}
      </h1>
      <p className="m-0 mb-5 text-[15px] leading-[1.45] text-ink">
        {state === "done" ? "All done. We won’t email you about this session again." : "We’ll take you off, and won’t email you if a place opens up."}
      </p>
      {state === "done" ? (
        <Link href="/sessions" className="block w-full text-center rounded-pill py-[13px] px-[18px] font-bold text-[15px] bg-ink text-cream">See what&rsquo;s on</Link>
      ) : (
        <button onClick={leave} disabled={state === "busy"} className="block w-full rounded-pill py-[13px] px-[18px] font-bold text-[15px] bg-ink text-cream disabled:opacity-60">
          {state === "busy" ? "One sec…" : "Leave the waitlist"}
        </button>
      )}
      {state === "error" && <p className="mt-3 text-[13px] text-ink">That didn&rsquo;t work. Try again, or email <a className="font-bold underline" href="mailto:hello@stretchyyoga.co.nz">hello@stretchyyoga.co.nz</a>.</p>}
    </main>
  );
}
