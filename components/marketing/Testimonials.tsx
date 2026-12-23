"use client";

// What Stretchy-goers say: word for word from Kimberley's quote cards
// (2 Dec 2026), ages one year on from when they were written. Swipe, scroll
// or use the arrows / dots. Sits just above the footer ("Welcome to the
// highlight of your week").

import { useEffect, useRef, useState } from "react";

const QUOTES: { quote: string; who: string }[] = [
  {
    quote: "I’m so glad I found Stretchy, there is so much to love! I love that there’s no pressure or commitment to a membership...but mostly I love the social side of the classes - the post class coffee and natter!",
    who: "Feona, 52 | Stretchy-goer of Fri AM | Since April ’25",
  },
  {
    quote: "I am 56 and much older than most of the people in the class but everyone who attends is super friendly, relaxed and non judgmental. I find it a super safe and friendly place to practice and so different to places I have practiced before where people can be a bit egotistical about their ability. I leave the class on a Friday feeling really good - in my body and in my heart. Stretchy feels like how yoga should be practiced.",
    who: "Kate, 57, NZ | Stretchy-goer of Fri AM | Since June ’25",
  },
  {
    quote: "Stretchy is a weekly highlight starting with friendly greetings from fellow yogis, varied yoga practices with different instructors and the warm banter over coffee at the local café. A great community with people from all walks of life open to chatting and making new connections.",
    who: "Patsy, 69 of NZ | Stretchy-goer of Thurs & Fri AM | Since Nov ’24",
  },
  {
    quote: "I’ve really enjoyed being part of the Stretchy community. The variety of teachers and styles is awesome, and I’ve met so many kind and interesting people.",
    who: "Steph, 38, NZ | Stretchy-goer of Fri AM | intermediate (but intermittent) yogi since Jan ’25",
  },
  {
    quote: "There’s always a friendly face, whether it’s Kimberley welcoming you at the door or someone you met in a previous class. The classes are always varied, as are the conversations that follow after.",
    who: "Sarah, 41, NZ | Stretchy-goer of Weds PM & Fri AM | Since Nov ’24",
  },
  {
    quote: "I thought this to be such an amazing way for me to meet new people and connect further… I started going regularly, and I really noticed an improvement in my practice, and also my wellbeing.",
    who: "George, 28 | Stretchy goer of all | Since Nov ’24",
  },
  {
    quote: "My partner and I had moved to Tāmaki Makaurau in April, and I was looking for fun things to do where I would hopefully meet some like-minded people. Wind forwards 5 months, and Stretchy has become one of my favourite things about living in Tāmaki Makaurau.",
    who: "Sarah, 30s, UK | Stretchy-goer of Weds PM | Since May ’25",
  },
];

function Arrow({ dir, onClick, disabled }: { dir: "prev" | "next"; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={dir === "prev" ? "Previous" : "Next"}
      className="inline-flex items-center justify-center w-11 h-11 rounded-full border-2 border-cream text-cream text-lg font-bold disabled:opacity-30"
    >
      {dir === "prev" ? "←" : "→"}
    </button>
  );
}

export default function Testimonials() {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setAt(Math.round(el.scrollLeft / el.clientWidth));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const n = Math.max(0, Math.min(QUOTES.length - 1, i));
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  };

  return (
    <section
      aria-label="What Stretchy-goers say"
      className="bg-purple text-cream border-t-2 border-ink px-[18px] py-[30px] lg:p-[60px_44px] flex flex-col gap-5 lg:gap-8"
    >
      <div className="font-mono text-[9px] lg:text-[11px] font-extrabold tracking-[0.14em] lg:tracking-[0.16em] text-center">
        STRETCHY-GOERS SAY
      </div>

      <div
        ref={track}
        className="flex overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {QUOTES.map((q, i) => (
          <figure
            key={i}
            className="m-0 w-full flex-shrink-0 snap-center flex flex-col items-center justify-center text-center gap-4 lg:gap-6 px-1 lg:px-[6%]"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${QUOTES.length}`}
          >
            <blockquote className="m-0 font-display text-[22px] leading-[1.02] lg:text-[38px] lg:leading-[1] max-w-[1000px]">
              &ldquo;{q.quote}&rdquo;
            </blockquote>
            <figcaption className="text-[13px] lg:text-[17px] leading-snug opacity-90 max-w-[760px]">{q.who}</figcaption>
          </figure>
        ))}
      </div>

      <div className="flex items-center justify-center gap-4">
        <Arrow dir="prev" onClick={() => go(at - 1)} disabled={at === 0} />
        <div className="flex gap-2">
          {QUOTES.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => go(i)}
              aria-label={`Show quote ${i + 1}`}
              aria-current={i === at}
              className={`w-2.5 h-2.5 rounded-full border-2 border-cream ${i === at ? "bg-cream" : "bg-transparent"}`}
            />
          ))}
        </div>
        <Arrow dir="next" onClick={() => go(at + 1)} disabled={at === QUOTES.length - 1} />
      </div>
    </section>
  );
}
