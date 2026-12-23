import Image from "next/image";
import { locationTheme } from "@/lib/locationColours";

// One pill per regular session, in its location's colour (lib/locationColours.ts).
// All go down to "What's on next". Herne Bay's purple is the hero background,
// so any pill that would vanish is reversed: cream with purple text.
const HERO_PURPLE = "#902F8A";
const LOCATIONS = ["St Heliers PM", "Ōrākei AM", "Ponsonby PM", "Herne Bay AM"].map((label) => {
  const t = locationTheme({ title: label });
  return t.accent === HERO_PURPLE
    ? { label, background: "#F7F0E8", color: HERO_PURPLE }
    : { label, background: t.accent, color: t.onAccent };
});

export default function Hero({ popups = false }: { popups?: boolean }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,.95fr)] bg-purple text-cream items-center">
      <div className="order-2 lg:order-1 px-[18px] py-[26px] pb-[22px] lg:p-[60px_44px] flex flex-col gap-4 lg:gap-[26px] justify-center">
        <div className="font-mono text-[9px] lg:text-[11px] font-extrabold tracking-[0.14em] lg:tracking-[0.16em]">
          STRETCHY &middot; A SOCIAL MOVEMENT &middot; TĀMAKI MAKAURAU
        </div>
        <h1 className="font-display text-[40px] lg:text-[61px] leading-[.92] lg:leading-[.9] m-0">
          Stretching bodies, minds and social circles.
        </h1>
        <p className="m-0 text-sm lg:text-base leading-[1.5] max-w-[470px]">
          Welcome to the Stretchy social movement. Where the more we move together, the better it gets for all. Actually. 👀
        </p>

        <div className="flex flex-col gap-2 lg:gap-3">
          <div className="flex gap-2 lg:gap-3 lg:flex-wrap">
            <a href="#about" className="flex-1 lg:flex-none inline-flex items-center justify-center h-12 lg:h-11 lg:px-[22px] bg-transparent text-cream border-2 border-cream rounded-pill text-[13px] lg:text-sm font-bold whitespace-nowrap">
              What&rsquo;s Stretchy?
            </a>
            <a href="#how-it-works" className="flex-1 lg:flex-none inline-flex items-center justify-center h-12 lg:h-11 lg:px-[22px] bg-transparent text-cream border-2 border-cream rounded-pill text-[13px] lg:text-sm font-bold whitespace-nowrap">
              <span className="lg:hidden">Social pricing?</span>
              <span className="hidden lg:inline">What&rsquo;s social pricing?</span>
            </a>
          </div>
          <div className="grid grid-cols-2 gap-2 lg:flex lg:gap-3 lg:flex-wrap">
            {LOCATIONS.map((l) => (
              <a
                key={l.label}
                href="#whats-on"
                className="inline-flex items-center justify-center h-12 lg:h-11 lg:px-[22px] border-2 border-cream rounded-pill text-[13px] lg:text-sm font-bold whitespace-nowrap"
                style={{ backgroundColor: l.background, color: l.color }}
              >
                {l.label}
              </a>
            ))}
            {/* Summer pop-ups (lib/popup.ts), in their green: only while there's one to book. */}
            {popups && (
              <a
                href="/sessions?show=popups"
                className="col-span-2 inline-flex items-center justify-center h-12 lg:h-11 lg:px-[22px] border-2 border-cream rounded-pill text-[13px] lg:text-sm font-bold whitespace-nowrap"
                style={{ backgroundColor: "#716F39", color: "#FFFFFF" }}
              >
                See summer pop-ups
              </a>
            )}
          </div>
        </div>
      </div>

      <div className="order-1 lg:order-2 px-[18px] pt-[26px] lg:p-[44px_44px_44px_0]">
        <Image
          src="/images/marketing/hero-mat-mugs.jpg"
          alt="Two mugs on a mat in the grass"
          width={640}
          height={520}
          priority
          className="block w-full h-[230px] lg:h-[520px] object-cover rounded-2xl lg:rounded-[20px] border-2 border-ink"
        />
      </div>
    </div>
  );
}
