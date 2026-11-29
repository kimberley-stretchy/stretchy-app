// Buddy Me Up on the run sheet and the teacher's before-you-start page: who's
// matched with who, and who's still waiting for a buddy. For the GEM, teacher
// and HQ, so they can help people find each other or answer "who's my buddy?".
// Hidden when nobody at the session has switched it on.

export type BuddyInfo = { groups: { no: number; names: string[] }[]; waiting: string[] };

export default function BuddyBox({ buddies }: { buddies?: BuddyInfo | null }) {
  if (!buddies || (buddies.groups.length === 0 && buddies.waiting.length === 0)) return null;
  return (
    <div className="border-2 border-ink rounded-2xl p-4 bg-white">
      <span className="font-mono text-[9px] font-extrabold tracking-[0.11em]">BUDDY ME UP 👋</span>
      {buddies.groups.length > 0 ? (
        <ul className="m-0 mt-2 p-0 list-none flex flex-col gap-1.5">
          {buddies.groups.map((g) => (
            <li key={g.no} className="text-sm leading-snug">
              <span className="font-mono text-[10px] font-extrabold text-ink/55 mr-1.5">{g.no}</span>
              <strong>{g.names.join(" + ")}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 mt-2 text-sm text-ink/70">Nobody&rsquo;s matched yet. We match people 36 hours out.</p>
      )}
      {buddies.waiting.length > 0 && (
        <p className="m-0 mt-2.5 text-[13px] text-ink/70 leading-snug">
          <strong className="text-ink">Waiting for a buddy:</strong> {buddies.waiting.join(", ")}
        </p>
      )}
      <p className="m-0 mt-2.5 text-[12px] text-ink/55 leading-snug">Help them find each other on the day. Buddies only know each other&rsquo;s first names.</p>
    </div>
  );
}
