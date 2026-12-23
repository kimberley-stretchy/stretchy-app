"use client";

import { useState } from "react";
import { alwaysOn } from "@/lib/alwaysOn";
import Link from "next/link";
import SMark from "@/components/SMark";
import HowToStretchy from "@/components/HowToStretchy";
import { MenuDrawer } from "@/components/MenuDrawer";
import CapacityPips from "@/components/CapacityPips";
import { maxPriceToPromise, priceRightNow } from "@/lib/pricing";
import PriceEnds from "@/components/PriceEnds";
import { roomLabel } from "@/lib/places";
import { phase } from "@/lib/sessionTimes";
import { NewTabLink, HOW_IT_WORKS_HREF } from "@/components/PolicyLinks";
import { locationTheme } from "@/lib/locationColours";
import { popupOf, popupPriceLine } from "@/lib/popup";
import { formatDay, formatTime } from "@/lib/sessionTimes";

const TYPE_COLORS: Record<string, string> = {
  yoga: "#902F8A", pilates: "#0000FF", breath: "#29ABE2",
  sound: "#716F39", flow: "#FCBB16", run: "#E96709", hiit: "#902F8A",
};
const TYPE_LABELS: Record<string, string> = {
  yoga: "YOGA", pilates: "PILATES", breath: "BREATH",
  sound: "SOUND", flow: "FLOW", run: "RUN", hiit: "HIIT",
};

type DBSession = {
  id: string;
  title: string;
  movement_type: string;
  starts_at: string;
  duration_mins: number;
  location_name: string;
  location_address?: string | null;
  cost_base: number;
  revenue_target: number;
  min_attendees: number;
  max_attendees: number;
  current_holds: number;
  state: string;
  description?: string | null;
  teacher_name?: string | null;
  popup?: unknown;
};

// Same label language as the homepage cards (lib/places.ts → roomLabel).
function getStatus(s: DBSession) {
  const holds = s.current_holds || 0;
  // Confirmed, or always going ahead (lib/alwaysOn.ts, until end of Feb 2027).
  const confirmed = s.state === "confirmed" || alwaysOn(s.starts_at);
  const short = holds < s.min_attendees;
  return {
    label: roomLabel(holds, s.min_attendees, s.max_attendees, confirmed).toUpperCase(),
    color: confirmed ? "#716F39" : short ? "#E96709" : "#14110F",
    // The most this person can pay: at-minimum price until 36 hrs out, current after.
    price: maxPriceToPromise(s.cost_base, s.revenue_target, s.min_attendees, holds, phase(s.starts_at, s.state) === "before36"),
    // The price right now, once more than the minimum are in (shown with the cap).
    now: priceRightNow(s.cost_base, s.revenue_target, s.min_attendees, holds),
  };
}

// A pop-up · set price session (lib/popup.ts): its own photo, one price, the
// drink included, and no price-drop lines.
function PopupCard({ s }: { s: DBSession }) {
  const p = popupOf(s)!;
  const holds = s.current_holds || 0;
  const full = holds >= s.max_attendees;
  const teacher = s.teacher_name?.split(" ")[0];
  return (
    <Link href={`/sessions/${s.id}`} className="block group">
      <div className="bg-white rounded-card border-2 border-ink overflow-hidden">
        {p.photo && (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.photo} alt="" className="block w-full h-44 object-cover border-b-2 border-ink" />
            <span className="absolute top-3 right-3 font-mono text-[11px] font-extrabold tracking-wide px-2.5 py-1 rounded-pill" style={{ backgroundColor: "#716F39", color: "#FFFFFF" }}>
              {full ? "FULL" : "SUMMER POP-UP"}
            </span>
          </div>
        )}
        <div className="p-4 flex flex-col gap-1">
          <h2 className="font-display font-bold text-ink leading-tight m-0" style={{ fontSize: "22px" }}>{s.title}</h2>
          <p className="text-sm text-ink m-0">{[formatDay(s.starts_at), formatTime(s.starts_at), teacher ? `with ${teacher}` : null].filter(Boolean).join(" · ")}</p>
          <p className="text-sm text-ink font-bold m-0">{popupPriceLine(p)}</p>
          <p className="font-mono text-xs font-bold uppercase tracking-wide m-0 mt-1" style={{ color: full ? "#14110F" : "#716F39" }}>
            {full ? "Full" : `${s.max_attendees} max`}
          </p>
        </div>
      </div>
    </Link>
  );
}

function SessionCard({ s }: { s: DBSession }) {
  if (popupOf(s)) return <PopupCard s={s} />;
  // Each location has its own colour (lib/locationColours.ts).
  const theme     = locationTheme(s);
  const typeColor = theme.accent;
  const typeLabel = TYPE_LABELS[s.movement_type] ?? s.movement_type.toUpperCase();
  const initial   = s.movement_type.charAt(0).toUpperCase();
  const status    = getStatus(s);
  const holds     = s.current_holds || 0;
  const startDate = new Date(s.starts_at);
  const dayStr    = startDate.toLocaleDateString("en-NZ", { timeZone: "Pacific/Auckland", weekday: "short", day: "numeric", month: "short" }).toUpperCase();
  const timeStr   = startDate.toLocaleTimeString("en-NZ", { timeZone: "Pacific/Auckland", hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
  // Confirmed, or always going ahead (lib/alwaysOn.ts, until end of Feb 2027).
  const confirmed = s.state === "confirmed" || alwaysOn(s.starts_at);

  return (
    <Link href={`/sessions/${s.id}`} className="block group">
      <div className="bg-white rounded-card border-2 border-ink p-4"
        style={confirmed ? { outline: "2px solid #716F39" } : undefined}>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold px-3 py-1.5 rounded-pill" style={{ backgroundColor: "#14110F", color: "#F7F0E8" }}>{dayStr}</span>
            <span className="font-mono text-xs font-semibold px-3 py-1.5 rounded-pill" style={{ backgroundColor: "#E1D5C6", color: "#6B6862" }}>{timeStr}</span>
          </div>
          <div className="w-10 h-10 rounded-card flex items-center justify-center font-bold text-base flex-shrink-0" style={{ backgroundColor: typeColor, color: theme.onAccent }}>
            {initial}
          </div>
        </div>
        <div className="flex items-center gap-2 mb-3">
          <span className="font-mono text-xs font-bold px-2.5 py-1.5 rounded-pill" style={{ backgroundColor: typeColor, color: theme.onAccent }}>{typeLabel}</span>
        </div>
        <h2 className="font-display font-bold text-ink leading-tight mb-1" style={{ fontSize: "22px" }}>{s.title}</h2>
        <p className="text-sm text-muted mb-1">{s.location_name}</p>
        {s.teacher_name && (
          <p className="text-sm text-ink mb-3">
            🧘 {s.description ? `${s.description} with ` : "With "}<strong>{s.teacher_name}</strong>
          </p>
        )}
        {!s.teacher_name && <div className="mb-2" />}
        <div className="mb-3">
          <CapacityPips min={s.min_attendees} max={s.max_attendees} held={holds} accent={typeColor} showMinLine />
          <PriceEnds
            className="font-mono text-[10px] font-extrabold tracking-[0.1em] text-ink/60 mt-1.5"
            openingPrice={status.price}
            floorPrice={status.price}
            nowPrice={status.now}
            held={holds}
            max={s.max_attendees}
            showEnds={false}
            minLine={{ min: s.min_attendees, price: status.price }}
          />
        </div>
        <div className="flex items-center justify-between">
          <p className="font-mono text-xs font-bold uppercase tracking-wide" style={{ color: status.color }}>
            {status.label}
          </p>
          <div className="font-mono font-bold text-sm px-3 py-1.5 rounded-pill flex-shrink-0 flex items-baseline gap-0.5" style={{ backgroundColor: typeColor, color: theme.onAccent }}>
<span className="text-xs font-semibold">$</span><span>{status.price.toFixed(2)}</span><span className="text-xs font-semibold ml-1">max</span>
          </div>
        </div>
      </div>
    </Link>
  );
}

export default function SessionsClient({ sessions, popupsOnly = false }: { sessions: DBSession[]; popupsOnly?: boolean }) {
  // "How it works" explains people-powered pricing, so it's hidden when everything
  // listed has one set price (Kinship). Any people-powered session brings it back.
  const setPriceOnly = sessions.length > 0 && sessions.every((s) => !!popupOf(s));
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <main className="min-h-screen bg-cream">
      <nav className="flex items-center justify-between px-5 py-4 max-w-lg mx-auto">
        <Link href="/" className="text-ink"><SMark size={32} /></Link>
        <button onClick={() => setMenuOpen(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-pill font-mono text-xs font-bold uppercase tracking-widest text-ink border border-border hover:bg-sand-dark transition-colors">
          ≡ MENU
        </button>
        <Link href="/notifications" className="flex items-center px-3 py-1.5 rounded-pill relative" style={{ backgroundColor: "#F7F0E8", border: "1px solid #D4CFC9" }} aria-label="My holds">
          <span className="text-base">🎟</span>
        </Link>
      </nav>

      <section className="px-5 pb-4 max-w-lg mx-auto">
        <h1 className="font-display font-bold text-ink" style={{ fontSize: "clamp(40px,11vw,54px)", letterSpacing: "-0.03em", lineHeight: "1.0" }}>
          {popupsOnly ? <>Summer<br />pop-ups.</> : <>Pick your<br />stretch.</>}
        </h1>
        <p className="text-muted text-sm mt-2">
          {popupsOnly
            ? <>{sessions.length} coming up. <Link href="/sessions" className="text-ink font-semibold underline underline-offset-2">See all sessions</Link></>
            : sessions.length === 0
            ? "No sessions yet — check back soon."
            : `${sessions.length} session${sessions.length !== 1 ? "s" : ""} coming up.`}
        </p>
        {!setPriceOnly && <p className="text-sm mt-1.5">
          <NewTabLink href={HOW_IT_WORKS_HREF} className="text-ink font-semibold underline underline-offset-2">How it works</NewTabLink>
        </p>}
      </section>

      <section className="px-4 pb-10 max-w-lg mx-auto space-y-3">
        {sessions.length === 0 ? (
          <div className="card text-center py-10">
            <p className="text-3xl mb-3">🧘</p>
            <p className="font-bold text-ink mb-2">Nothing on yet</p>
            <p className="text-muted text-sm">Sessions will appear here once they're listed. Check back soon!</p>
          </div>
        ) : (
          sessions.map(s => <SessionCard key={s.id} s={s} />)
        )}
      </section>

      {!setPriceOnly && <div className="px-4 pb-4 max-w-lg mx-auto"><HowToStretchy /></div>}

      <div className="px-4 pb-12 max-w-lg mx-auto">
        <div className="card text-center py-6">
          <p className="text-muted text-sm mb-3">Don't see what you're after?</p>
          <Link href="/suggest" className="btn-ghost text-sm px-5 py-2.5">Suggest a Stretchy</Link>
        </div>
      </div>

      <MenuDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />
    </main>
  );
}
