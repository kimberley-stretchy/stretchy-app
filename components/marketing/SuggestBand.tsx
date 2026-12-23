"use client";

import { useState, useEffect } from "react";
import { suggestionTitle, type BoardSuggestion } from "@/components/suggest/SuggestionCard";
import MeTooContact from "@/components/suggest/MeTooContact";

export type MarketingSuggestion = BoardSuggestion;

const VOTED_KEY = "stretchy-suggestion-votes";

function loadVoted(): Set<string> {
  try {
    const raw = localStorage.getItem(VOTED_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}
function saveVoted(voted: Set<string>) {
  try {
    localStorage.setItem(VOTED_KEY, JSON.stringify(Array.from(voted)));
  } catch {
    // ignore — worst case someone can vote again next visit
  }
}

function HeartIcon({ voted }: { voted: boolean }) {
  return (
    <svg viewBox="0 0 24 22" width="20" height="18" aria-hidden>
      <path
        d="M12 20.2 3.6 12A5.3 5.3 0 0 1 12 5.4a5.3 5.3 0 0 1 8.4 6.6Z"
        fill={voted ? "#14110F" : "none"}
        stroke="#14110F"
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SuggestionRow({ s, voted, onVote }: { s: BoardSuggestion; voted: boolean; onVote: (id: string) => void }) {
  const title = suggestionTitle(s);
  return (
    <button
      type="button"
      onClick={() => onVote(s.id)}
      disabled={voted}
      aria-label={voted ? `You voted for ${title}` : `Vote for ${title}`}
      className="w-full lg:min-h-[96px] text-left flex items-center gap-3 lg:gap-2.5 rounded-2xl lg:rounded-[18px] border-2 border-ink px-3.5 py-3 lg:px-3 lg:py-3 bg-transparent"
    >
      <span className="w-10 h-10 rounded-full border-2 border-ink flex items-center justify-center flex-shrink-0">
        <HeartIcon voted={voted} />
      </span>
      <span className="min-w-0">
        <span className="block font-display text-[17px] lg:text-[16px] leading-none">{title}</span>
        {s.notes && <span className="block text-[11px] font-medium mt-1">{s.notes}</span>}
      </span>
    </button>
  );
}

export default function SuggestBand({ suggestions }: { suggestions: MarketingSuggestion[] }) {
  const [items] = useState(suggestions);
  const [voted, setVoted] = useState<Set<string>>(new Set());
  const [errorId, setErrorId] = useState<string | null>(null);
  // The suggestion someone just voted for in this visit — they're offered an
  // email field so HQ can tell them if it becomes a session.
  const [askEmailFor, setAskEmailFor] = useState<string | null>(null);

  // Persisted per-browser so a reload doesn't let the same person vote again —
  // a real server-side one-vote-per-person system (with signed-in + anonymous
  // reconciliation) is a larger piece of work not built in this pass.
  useEffect(() => { setVoted(loadVoted()); }, []);

  async function handleVote(id: string) {
    if (voted.has(id)) return;
    const next = new Set(voted).add(id);
    setVoted(next);
    saveVoted(next);
    setErrorId(null);

    const target = items.find((s) => s.id === id);
    if (target?.isPlaceholder) return; // example content — nothing real to vote on yet

    try {
      const res = await fetch("/api/suggestions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error();
      setAskEmailFor(id);
    } catch {
      const reverted = new Set(voted);
      reverted.delete(id);
      setVoted(reverted);
      saveVoted(reverted);
      setErrorId(id);
    }
  }

  const board = items.slice(0, 4);

  return (
    <div className="bg-cream lg:bg-olive lg:border-t-2 lg:border-ink px-[14px] py-[14px] lg:px-0 lg:py-0">
      <div
        id="suggest"
        className="bg-olive text-ink rounded-[24px] lg:rounded-none border-2 border-ink lg:border-0 px-[18px] py-[22px] lg:p-[36px_44px]"
      >
      {/* Desktop: the pitch in one row, then the four ideas side by side (Kimberley, 23 Dec 2026). */}
      <div>
        <div className="lg:flex lg:items-end lg:justify-between lg:gap-10">
        <div className="flex flex-col gap-3 lg:gap-2.5">
          <div className="font-mono text-[9px] lg:text-[11px] font-extrabold tracking-[0.15em]">SUGGEST A STRETCHY</div>
          <h2 className="font-display text-[28px] lg:text-[38px] leading-[1] lg:leading-[.94] m-0">
            Tell us where you want one.
          </h2>
          <p className="m-0 text-[13px] lg:text-[15px] font-medium leading-[1.55]">
            <span className="lg:hidden">A session, a movement, a location, a social stretch. Outside of Auckland too.</span>
            <span className="hidden lg:inline">
              Suggest a session, a type of movement, a location, a social stretch. We&rsquo;ll see what we can do. Outside of Auckland too!
            </span>
          </p>
        </div>
          <a
            href="/suggest"
            className="hidden lg:inline-flex items-center justify-center bg-ink text-cream border-2 border-ink rounded-pill h-12 flex-shrink-0 px-8 text-sm font-bold whitespace-nowrap"
          >
            Suggest your own
          </a>
        </div>

        <div className="lg:hidden h-[2px] bg-ink my-4" />

        {/* The board */}
        <div className="lg:mt-6">
          <div className="hidden lg:block font-mono text-[11px] font-extrabold tracking-[0.13em] mb-3">
            WHAT PEOPLE ARE ASKING FOR
          </div>
          {board.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-[9px] lg:gap-4 items-start">
              {board.map((s) => (
                <div key={s.id} className="flex flex-col gap-2">
                  <SuggestionRow s={s} voted={voted.has(s.id)} onVote={handleVote} />
                  {askEmailFor === s.id && (
                    <div className="px-1 pb-1 [&_p]:opacity-100">
                      <MeTooContact suggestionId={s.id} olive={false} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {errorId && <p className="text-xs font-semibold mt-2">Couldn&rsquo;t save that — try again.</p>}
        </div>
      </div>

      <a
        href="/suggest"
        className="lg:hidden mt-4 inline-flex w-full items-center justify-center h-12 bg-ink text-cream border-2 border-ink rounded-pill text-sm font-bold"
      >
        Suggest your own
      </a>
      </div>
    </div>
  );
}
