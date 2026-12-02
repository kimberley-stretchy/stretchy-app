// Buddy Me Up on the home page: its own purple section under the Social
// Stretch (Kimberley, 2 Dec 2026). Approved copy from the Nov 2026 explainer
// (SOCIAL_BOOKING_BRIEF.md section 6). How it works step 01 links here
// (#buddy-me-up).

const STEPS = [
  { icon: "🙋", title: "Switch it on", text: "Hold your place, then switch on Buddy Me Up on your booking page. Add a little hello if you like." },
  { icon: "✉️", title: "We introduce you", text: "36 hrs out, we email you your buddy: their first name and hello. Uneven numbers? A few of you go together." },
  { icon: "☕", title: "Find each other", text: "Look out for each other on the day, then grab a coffee or a drink together at the Social Stretch." },
];

// A little picture of it working, in the same style as the booking page and
// the email: the switch, then "Meet your Stretchy Buddy". Example names only.
function BuddyGraphic() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-[320px] lg:max-w-[340px]">
      <div className="bg-cream text-ink border-2 border-ink rounded-[26px] p-3.5 shadow-[6px_6px_0_#14110F] flex flex-col gap-2.5 -rotate-2">
        <div className="bg-white border-2 border-ink rounded-2xl px-3.5 py-3 flex items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[9px] font-extrabold tracking-[0.12em]">COMING SOLO?</div>
            <div className="font-bold text-[15px] leading-tight">Buddy Me Up</div>
          </div>
          <span className="relative inline-block w-[46px] h-[26px] rounded-full bg-purple border-2 border-ink flex-shrink-0">
            <span className="absolute top-[2px] right-[2px] w-[18px] h-[18px] rounded-full bg-cream border-2 border-ink" />
          </span>
        </div>
        <div className="bg-sky border-2 border-ink rounded-2xl px-3.5 py-3">
          <div className="font-mono text-[9px] font-extrabold tracking-[0.12em]">36 HRS OUT · YOUR INBOX</div>
          <div className="font-display text-[22px] leading-none mt-1.5">Meet your Stretchy Buddy. 👋</div>
          <div className="mt-3 bg-white border-2 border-ink rounded-xl px-3 py-2.5">
            <div className="font-display text-[20px] leading-none">Sam</div>
            <p className="m-0 mt-1.5 text-[13px] leading-snug italic">&ldquo;First time too! I&rsquo;ll be the one in the green top.&rdquo;</p>
          </div>
        </div>
        <div className="flex items-center justify-center gap-2 pt-0.5">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-yellow border-2 border-ink font-bold text-sm">J</span>
          <span className="text-lg">🤝</span>
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-orange border-2 border-ink font-bold text-sm">S</span>
          <span className="font-mono text-[10px] font-extrabold tracking-[0.1em] ml-1.5">THEN ☕ TOGETHER</span>
        </div>
      </div>
    </div>
  );
}

export default function BuddyBand() {
  return (
    <div
      id="buddy-me-up"
      className="bg-purple text-cream border-t-2 border-ink px-[18px] py-[26px] lg:p-[60px_44px] scroll-mt-4"
    >
      <div className="flex flex-col lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-6 lg:gap-12 lg:items-center max-w-[1200px]">
        <div className="flex flex-col gap-3.5 lg:gap-[18px]">
          <div className="font-mono text-[9px] lg:text-[11px] font-extrabold tracking-[0.14em] lg:tracking-[0.16em]">NEW · BUDDY ME UP 👋</div>
          <h2 className="font-display text-[34px] lg:text-[50px] leading-[.94] lg:leading-[.92] m-0">Coming solo? We&rsquo;ll buddy you up.</h2>
          <p className="m-0 text-sm lg:text-[15px] leading-[1.55] lg:max-w-[620px]">
            Coming solo, or just keen to meet someone new? With <strong>Buddy Me Up</strong>, we&rsquo;ll introduce you to someone else at your session, so you&rsquo;ve got a friendly face to look out for.
          </p>

          <ol className="m-0 p-0 list-none flex flex-col gap-2.5">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-3 items-start rounded-2xl bg-cream text-ink border-2 border-ink p-3 lg:p-3.5">
                <span className="text-2xl flex-shrink-0" aria-hidden>{s.icon}</span>
                <div>
                  <p className="m-0 font-bold text-sm lg:text-[15px]">{i + 1}. {s.title}</p>
                  <p className="m-0 text-[13px] lg:text-sm leading-[1.5] text-ink/70">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>

          <p className="m-0 text-[13px] lg:text-sm leading-[1.5]">
            We only share first names and a little hello, nothing else. <strong>Come solo, leave with a crew.</strong>
          </p>

          <a
            href="#whats-on"
            className="self-stretch lg:self-start inline-flex items-center justify-center h-12 px-[26px] bg-cream text-ink border-2 border-ink rounded-pill text-[15px] font-bold"
          >
            See what&rsquo;s on
          </a>
        </div>

        <BuddyGraphic />
      </div>
    </div>
  );
}
