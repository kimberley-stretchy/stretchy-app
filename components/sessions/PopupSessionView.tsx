import InfoRows from "@/components/sessions/InfoRows";
import { NewTabLink, CANCELLATION_POLICY_HREF } from "@/components/PolicyLinks";
import { sessionTimes } from "@/lib/sessionTimes";
import { locationTheme } from "@/lib/locationColours";
import {
  popupOf, popupPriceSentence, popupFreeCancel, popupNamesLine, longDay, POPUP_WEATHER,
} from "@/lib/popup";
import type { SessionViewData } from "@/components/sessions/SessionView";

// The session page for a pop-up · set price session (KINSHIP_POPUPS_BRIEF.md
// section 3). Same building blocks as the usual page (SessionView), with the
// pop-up's own words: one price with the drink included, free to cancel up
// to 24 hours before, the weather call, and no price-drop lines at all.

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

  return (
    <div className="px-[18px] flex flex-col gap-4">
      {p.photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.photo} alt="" className="block w-full rounded-card border-2 border-ink object-cover" style={{ aspectRatio: "4 / 3" }} />
      )}

      {/* Headline and intro */}
      <div className="flex flex-col gap-2.5 items-start">
        <h1 className="font-display font-bold text-ink m-0 uppercase" style={{ fontSize: "clamp(30px, 8.5vw, 40px)", lineHeight: 0.95 }}>
          {p.headline || s.title}
        </h1>
        {p.intro && <p className="m-0 text-[15px] leading-[1.45] text-ink">{p.intro}</p>}
      </div>

      {/* How it goes */}
      <div className="flex flex-col gap-1.5">
        <p className="m-0 font-mono text-[10px] font-extrabold tracking-[0.08em] uppercase" style={{ color: accent }}>How it goes</p>
        <ul className="m-0 pl-5 flex flex-col gap-1 text-[14px] leading-[1.4] text-ink list-disc">
          {howItGoes.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </div>

      {/* Price, in the outline box */}
      <div className="rounded-card border-2 border-ink p-4 flex flex-col gap-1" style={{ background: "#FFFFFF" }}>
        <p className="m-0 font-mono text-[10px] font-extrabold tracking-[0.08em] uppercase text-ink/60">Price</p>
        <p className="m-0 font-bold text-ink text-[17px] leading-[1.35]">{popupPriceSentence(p)}</p>
      </div>

      {/* Hold my place (or Join the waitlist) */}
      <div className="-mt-1">{action}</div>

      {/* The session, as rows */}
      <InfoRows
        closed
        rows={[
          s.location_name && { label: "Where", color: "#14110F", bold: `${[s.location_name, s.location_address].filter(Boolean).join(", ")}${p.outdoors ? " (outside)" : ""}` },
          { label: "When", color: "#902F8A", bold: `${longDay(s.starts_at)}, ${t.startTime}` },
          bringTitle && { label: "Bring", color: "#0000FF", bold: bringTitle, grey: bringNote || undefined },
          { label: "Places", color: "#E96709", bold: `${s.max_attendees} max` },
          p.outdoors && { label: "Weather", color: "#716F39", bold: "We’ll make the call the night before" },
        ]}
      />

      {/* Cancelling */}
      <div className="flex flex-col gap-1.5 text-[13px] leading-[1.45] text-ink/70">
        <p className="m-0 font-mono text-[10px] font-extrabold tracking-[0.08em] uppercase text-ink/60">Cancelling</p>
        <p className="m-0"><strong className="text-ink">{popupFreeCancel(s)}</strong></p>
        {p.outdoors && <p className="m-0">{POPUP_WEATHER}</p>}
        <p className="m-0 font-bold">
          <NewTabLink href={CANCELLATION_POLICY_HREF}>Cancellation policy</NewTabLink>
        </p>
      </div>

      {names && <p className="m-0 text-[13px] leading-[1.45] text-ink/70">{names}</p>}

      <p className="m-0 text-[14px] font-bold text-ink">Every body welcome. Come solo, leave with a crew.</p>
    </div>
  );
}
