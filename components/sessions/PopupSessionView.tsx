import InfoRows from "@/components/sessions/InfoRows";
import { NewTabLink, CANCELLATION_POLICY_HREF } from "@/components/PolicyLinks";
import CapacityPips from "@/components/CapacityPips";
import { styleAndLevel } from "@/lib/sessionDisplay";
import { sessionTimes } from "@/lib/sessionTimes";
import { locationTheme } from "@/lib/locationColours";
import {
  popupOf, popupPrice, popupNamesLine, freeCancelHours, canCancelFree, POPUP_WEATHER,
} from "@/lib/popup";
import type { SessionViewData } from "@/components/sessions/SessionView";

// The session page for a pop-up · set price session (KINSHIP_POPUPS_BRIEF.md
// section 3). Laid out like the usual page (SessionView): title, the session as
// rows, the price box, the button, the grey timing rows, the policy link. Only
// the price and drink wording differ. The pop-up's photo, intro and "How it
// goes" follow underneath (Kimberley, 24 Dec 2026). No price-drop lines at all.

export type PopupViewData = SessionViewData & {
  popup?: unknown;
  gemName?: string | null;
  what_to_bring?: string[] | null;
  bring_title?: string | null;
  bring_note?: string | null;
};

const first = (n?: string | null) => n?.trim().split(/\s+/)[0] || null;

export default function PopupSessionView({ s, action }: { s: PopupViewData; action: React.ReactNode }) {
  const p = popupOf(s)!;
  const t = sessionTimes(s);
  const accent = locationTheme(s).accent;
  const teacher = first(s.teacherName);
  const gem = first(s.gemName);
  const venue = p.venueShort || s.location_name;
  const mins = s.duration_mins || 60;

  const howItGoes = [
    `${t.startTime}: ${mins} minutes of yoga${p.outdoors ? " outside" : ""}${teacher ? ` with ${teacher}` : ""}`,
    p.drink ? `Then the Social Stretch: your ${p.drink} from ${venue}, plus chats` : "Then the Social Stretch: coffee and chats",
    teacher && gem ? `Say kia ora to ${teacher} and ${gem}, your GEM` : gem ? `Say kia ora to ${gem}, your GEM` : teacher ? `Say kia ora to ${teacher}` : null,
    "BYO mat, make some new mates",
  ].filter(Boolean) as string[];

  // HQ's "Bring with you" lines; the older what-to-bring list if those are empty.
  const bringTitle = (s.bring_title ?? "").trim() || (s.what_to_bring ?? []).filter(Boolean).join(", ");
  const bringNote = (s.bring_note ?? "").trim();
  const names = popupNamesLine(p);

  const { style, level } = styleAndLevel(s.description, s.movement_type);
  const holds = s.current_holds || 0;
  const full = holds >= s.max_attendees;
  const free = canCancelFree(s);
  const social = (s.social_stretch_venue ?? "").split("·")[0].trim() || (p.drink ? venue : "");

  return (
    <div className="px-[18px] flex flex-col gap-4">
      {/* 1. Title, with the green chip */}
      <div className="flex flex-col gap-2.5 items-start">
        <span className="font-mono text-[10px] font-extrabold tracking-[0.08em] uppercase rounded-pill px-[9px] py-1 text-white" style={{ background: accent }}>
          Summer pop-up
        </span>
        <h1 className="font-display font-bold text-ink m-0 uppercase" style={{ fontSize: "clamp(30px, 8.5vw, 40px)", lineHeight: 0.95 }}>
          {/* Keep "pop-up" in one piece when the title wraps. */}
          {s.title.split(/(pop-up)/i).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part))}
        </h1>
      </div>

      {/* 2. The session, as rows */}
      <InfoRows
        rows={[
          { label: "When", color: "#902F8A", bold: t.day, grey: [t.timeRange, `${mins} min`, level].filter(Boolean).join(" · ") },
          s.location_name && { label: "Where", color: "#14110F", bold: s.location_name, grey: `${s.location_address || ""}${p.outdoors ? " (outside)" : ""}`.trim() || undefined },
          { label: "Movement", color: "#0000FF", bold: style, grey: s.teacherName ? `with ${s.teacherName}` : undefined },
          social && { label: "Social", color: "#E96709", bold: social, grey: `From ${t.endTime} · ${p.drink ? `${p.drink} included` : "pay your own way"}` },
        ]}
      />

      {/* 3. Price, in the outline box */}
      <div className="border-2 border-ink rounded-[22px] p-4 flex flex-col gap-[10px] bg-cream">
        <div>
          <p className="m-0 font-mono font-extrabold text-ink leading-none tabular-nums" style={{ fontSize: 44 }}>{popupPrice(p)}</p>
          <p className="m-0 mt-1 text-[13px] text-ink/60">per person &middot; incl. GST</p>
          {p.drink && <p className="m-0 mt-1.5 text-[14px] font-bold text-ink">Your {p.drink} is included in your ticket.</p>}
        </div>
        <div className="flex justify-between gap-3 font-mono text-[11px] font-extrabold tracking-[0.08em] uppercase text-ink/60">
          <span className="text-ink">{full ? `${holds} in · full` : holds > 0 ? `${holds} in · still room to join` : "Room to join"}</span>
          <span className="whitespace-nowrap">{s.max_attendees} max</span>
        </div>
        <div role="img" aria-label={`${holds} of ${s.max_attendees} places held`}>
          <CapacityPips min={0} max={s.max_attendees} held={holds} accent={accent} />
        </div>
      </div>

      {/* 4. Hold my place */}
      <div className="-mt-1">{action}</div>

      {/* 5. Timing rows, all grey */}
      <InfoRows
        tone="grey"
        labelWidth={96}
        closed
        rows={[
          { label: `Up to ${freeCancelHours(s)} hrs out`, bold: free ? "Free to cancel" : "Free cancelling has closed" },
          p.outdoors && { label: "The night before", bold: "We make the weather call", grey: POPUP_WEATHER },
          { label: "30 mins out", bold: `We charge your card ${popupPrice(p)}` },
        ]}
      />

      {/* 6. Link */}
      <p className="m-0 text-[13px] font-bold text-ink/60">
        <NewTabLink href={CANCELLATION_POLICY_HREF}>Cancellation policy</NewTabLink>
      </p>

      {/* 7. About this pop-up */}
      {p.photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.photo} alt="" className="block w-full rounded-card border-2 border-ink object-cover mt-2" style={{ aspectRatio: "4 / 3" }} />
      )}
      {(p.headline || p.intro) && (
        <div className="flex flex-col gap-2 items-start">
          {p.headline && <h2 className="font-display font-bold text-ink m-0 uppercase" style={{ fontSize: "clamp(22px, 6vw, 28px)", lineHeight: 1 }}>{p.headline}</h2>}
          {p.intro && <p className="m-0 text-[15px] leading-[1.45] text-ink">{p.intro}</p>}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <p className="m-0 font-mono text-[10px] font-extrabold tracking-[0.08em] uppercase" style={{ color: accent }}>How it goes</p>
        <ul className="m-0 pl-5 flex flex-col gap-1 text-[14px] leading-[1.4] text-ink list-disc">
          {howItGoes.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </div>
      {bringTitle && <InfoRows closed rows={[{ label: "Bring", color: "#0000FF", bold: bringTitle, grey: bringNote || undefined }]} />}
      {names && <p className="m-0 text-[13px] leading-[1.45] text-ink/70">{names}</p>}
      <p className="m-0 text-[14px] font-bold text-ink">Every body welcome. Come solo, leave with a crew.</p>
    </div>
  );
}
