// Buddy Me Up on the home page: its own purple section under the Social
// Stretch (Kimberley, 2 Dec 2026). Approved copy from the Nov 2026 explainer
// (SOCIAL_BOOKING_BRIEF.md section 6). How it works step 01 links here
// (#buddy-me-up).
//
// Same style as the rest of the site: boxes are the background colour with a
// keyline only, straight on, no shadows. Each step shows a little bit of the
// real thing (the switch, the email, finding each other). Example names only.

import type React from "react";

// The little screens are white with purple detail, like the real booking page and email.
const LINE = "bg-white text-purple border-2 border-white rounded-2xl";

function Kicker({ children }: { children: React.ReactNode }) {
  return <div className="font-mono text-[9px] lg:text-[10px] font-extrabold tracking-[0.12em]">{children}</div>;
}

// 1. The switch on the booking page, with a hello.
function SwitchOn() {
  return (
    <div className={`${LINE} p-3 flex flex-col gap-2.5`} aria-hidden>
      <Kicker>YOUR BOOKING</Kicker>
      <div className="flex items-center justify-between gap-3">
        <span className="font-bold text-[15px]">Buddy Me Up</span>
        <span className="relative inline-block w-[46px] h-[26px] rounded-full bg-purple flex-shrink-0">
          <span className="absolute top-[3px] right-[3px] w-5 h-5 rounded-full bg-white" />
        </span>
      </div>
      <div className="border-2 border-purple rounded-xl px-3 py-2">
        <div className="font-mono text-[9px] font-extrabold tracking-[0.1em] opacity-70">SAY HELLO</div>
        <p className="m-0 mt-0.5 text-[13px] leading-snug">First time! Love a flat white.</p>
      </div>
    </div>
  );
}

// 2. The intro email, 36 hrs out.
function IntroEmail() {
  return (
    <div className={`${LINE} p-3 flex flex-col gap-2`} aria-hidden>
      <Kicker>YOUR INBOX · 36 HRS OUT</Kicker>
      <div className="font-display text-[20px] leading-none">Meet your Stretchy Buddy. 👋</div>
      <div className="border-2 border-purple rounded-xl px-3 py-2">
        <div className="font-display text-[18px] leading-none">Sam</div>
        <p className="m-0 mt-1 text-[13px] leading-snug italic">&ldquo;Me too! I&rsquo;ll be in the green top.&rdquo;</p>
      </div>
    </div>
  );
}

// 3. On the day: found each other, then the Social Stretch.
function OnTheDay() {
  return (
    <div className={`${LINE} p-3 flex flex-col gap-2.5`} aria-hidden>
      <Kicker>ON THE DAY</Kicker>
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center justify-center w-10 h-10 rounded-full border-2 border-purple font-bold">J</span>
        <span className="text-lg">🤝</span>
        <span className="inline-flex items-center justify-center w-10 h-10 rounded-full border-2 border-purple font-bold">S</span>
        <span className="ml-1 text-[13px] font-bold leading-tight">Found each other ✓</span>
      </div>
      <div className="border-2 border-purple rounded-xl px-3 py-2 flex items-center justify-between gap-2">
        <span className="text-[13px] font-bold">☕ Social Stretch</span>
        <span className="font-mono text-[10px] font-extrabold tracking-[0.08em]">FLAT WHITE × 2</span>
      </div>
    </div>
  );
}

const STEPS: { title: string; text: string; ui: React.ReactNode }[] = [
  { title: "Switch it on", text: "Hold your place, then switch on Buddy Me Up on your booking page. Add a little hello if you like.", ui: <SwitchOn /> },
  { title: "We introduce you", text: "36 hrs out, we email you your buddy: their first name and hello. Uneven numbers? A few of you go together.", ui: <IntroEmail /> },
  { title: "Find each other", text: "Look out for each other on the day, then grab a coffee or a drink together at the Social Stretch.", ui: <OnTheDay /> },
];

export default function BuddyBand() {
  return (
    <div
      id="buddy-me-up"
      className="bg-purple text-cream border-t-2 border-ink px-[18px] py-[26px] lg:p-[60px_44px] flex flex-col gap-[14px] lg:gap-9 scroll-mt-4"
    >
      <div className="flex flex-col gap-[14px] max-w-[800px]">
        <div className="font-mono text-[9px] lg:text-[11px] font-extrabold tracking-[0.14em] lg:tracking-[0.16em]">NEW · BUDDY ME UP 👋</div>
        <h2 className="font-display text-[34px] lg:text-[50px] leading-[.94] lg:leading-[.92] m-0">Coming solo? We&rsquo;ll buddy you up.</h2>
        <p className="m-0 text-sm lg:text-[15px] leading-[1.55]">
          Coming solo, or just keen to meet someone new? With <strong>Buddy Me Up</strong>, we&rsquo;ll introduce you to someone else at your session, so you&rsquo;ve got a friendly face to look out for.
        </p>
      </div>

      <ol className="m-0 p-0 list-none flex flex-col gap-[9px] lg:grid lg:grid-cols-3 lg:gap-[14px] lg:items-stretch">
        {STEPS.map((s, i) => (
          <li key={s.title} className="border-2 border-cream rounded-2xl lg:rounded-[20px] p-4 lg:p-5 flex flex-col gap-3">
            <span className="font-mono text-[11px] lg:text-[12px] font-extrabold tracking-[0.12em]">0{i + 1}</span>
            <div className="font-display text-[22px] lg:text-[21px] leading-none">{s.title}</div>
            <p className="m-0 text-[13px] leading-[1.5]">{s.text}</p>
            <div className="mt-auto pt-1">{s.ui}</div>
          </li>
        ))}
      </ol>

      <p className="m-0 text-[13px] lg:text-sm leading-[1.6] lg:max-w-[820px]">
        We only share first names and a little hello, nothing else. <strong>Come solo, leave with a crew.</strong>
      </p>

      <a
        href="#whats-on"
        className="self-stretch lg:self-start inline-flex items-center justify-center bg-yellow text-ink border-2 border-cream rounded-pill h-12 lg:h-11 px-[22px] text-[15px] lg:text-sm font-bold whitespace-nowrap"
      >
        See what&rsquo;s on
      </a>
    </div>
  );
}
