"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SUMMER_BANNER_ON } from "@/lib/summerBanner";

// The summer banner across the top of every customer page (KINSHIP_POPUPS_BRIEF.md
// section 1). A slow ticker; still and centred for anyone who's turned off
// motion on their device; pauses on hover or keyboard focus. Not shown in HQ,
// the team view, or on stretchy.social. Switch off in lib/summerBanner.ts.
//
// Yellow is otherwise kept for prices. Kimberley asked for it here (21 Dec
// 2026): a one-off. Purple on yellow is ~4.1:1, so the text is bold and 14px.

const HIDDEN_PREFIXES = ["/admin", "/host", "/gem", "/partner", "/venue", "/social-site", "/mfa-setup"];

// Once someone's on What's on or booking a session, the banner has done its job:
// hide it there, and for the rest of their visit (Kimberley, 22 Dec 2026).
const BOOKING_PREFIXES = ["/sessions", "/hold", "/shout", "/gift", "/notifications"];
const SEEN_KEY = "stretchy_summer_banner_done";

function Message({ copy }: { copy?: boolean }) {
  return (
    <span className="summer-banner__item" aria-hidden={copy ? true : undefined}>
      Stretchy evenings &amp; summer pop-ups are here. More chances to connect to yourself &amp; others this summer.{" "}
      <Link href="/sessions" className="underline underline-offset-2" tabIndex={copy ? -1 : undefined}>
        View sessions here
      </Link>
    </span>
  );
}

export default function SummerBanner() {
  const pathname = usePathname() ?? "/";
  const [socialHost, setSocialHost] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => { setSocialHost(window.location.hostname.endsWith("stretchy.social")); }, []);

  const inBooking = BOOKING_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  useEffect(() => {
    try {
      if (inBooking) sessionStorage.setItem(SEEN_KEY, "1");
      setDone(sessionStorage.getItem(SEEN_KEY) === "1");
    } catch { /* private browsing: just hide on the booking pages */ }
  }, [inBooking]);

  if (!SUMMER_BANNER_ON || socialHost || inBooking || done) return null;
  if (HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;

  return (
    <div className="summer-banner" style={{ background: "#FCBB16", color: "#902F8A" }} role="region" aria-label="Summer at Stretchy">
      <div className="summer-banner__track">
        <Message />
        <Message copy />
      </div>
    </div>
  );
}
