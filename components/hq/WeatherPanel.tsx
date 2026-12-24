"use client";

import { useState } from "react";
import { relativeDay } from "@/lib/relativeDay";
import { formatDay, formatTime } from "@/lib/sessionTimes";

// HQ's weather call for an outdoor pop-up (lib/weatherCall.ts). Pick one, read
// what will happen, then send. Nothing goes out until the last button.

export type WeatherStamp = { call: "on" | "off" | "moved"; at: string; from?: string };
type Choice = "on" | "off" | "moved";

const INK = "#14110F";
const MONO = "'JetBrains Mono', monospace";
const pill = (on = false): React.CSSProperties => ({
  padding: "9px 16px", borderRadius: 999, cursor: "pointer", border: `2px solid ${INK}`,
  background: on ? INK : "transparent", color: on ? "#F7F0E8" : INK,
  fontFamily: MONO, fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", whiteSpace: "nowrap",
});
const field: React.CSSProperties = { padding: "8px 12px", borderRadius: 10, background: "#fff", border: `2px solid ${INK}`, color: INK, fontSize: 14, fontFamily: "inherit" };

/** The moment a New Zealand date and time happens, daylight saving included. */
export function nzToISO(date: string, time: string): string | null {
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (isNaN(wall)) return null;
  const asNZ = (ms: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Pacific/Auckland", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(ms).map((x) => [x.type, x.value]));
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  };
  let ms = wall - 12 * 3600_000;
  for (let i = 0; i < 2; i++) ms += wall - asNZ(ms);
  return new Date(ms).toISOString();
}

export default function WeatherPanel({ session: s, onDone }: {
  session: { id: string; starts_at: string; current_holds: number; weather_call?: WeatherStamp | null };
  onDone: () => void;
}) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState(() => new Date(s.starts_at).toLocaleTimeString("en-GB", { timeZone: "Pacific/Auckland", hour: "2-digit", minute: "2-digit" }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const day = relativeDay(s.starts_at);
  const soon = day === "today" || day === "tomorrow";
  const saidOn = s.weather_call?.call === "on";
  const newISO = date && time ? nzToISO(date, time) : null;
  const people = `${s.current_holds} place${s.current_holds === 1 ? "" : "s"}`;

  const what = choice === "on"
    ? `Everyone booked (${people}), the teacher and the venue are emailed: "We’re on for ${day}".`
    : choice === "off"
    ? `This calls it off for good. Everyone booked (${people}), the teacher and the venue are emailed. Nobody is charged. This can’t be undone.`
    : choice === "moved"
    ? newISO
      ? `Moves to ${formatDay(newISO)}, ${formatTime(newISO)}. Everyone keeps their place (${people}) and can cancel for free until 24 hours before. The teacher and venue are emailed the new date, so check they can do it first.`
      : "Pick the new date. It needs to be at least 48 hours away."
    : null;

  async function send() {
    if (!choice || busy || (choice === "moved" && !newISO)) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/sessions/${s.id}/weather`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ call: choice, startsAt: choice === "moved" ? newISO : undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDone(true);
        setMsg(data.warning ? `Saved, but: ${data.warning}` : `Done. ${data.told} ${data.told === 1 ? "person" : "people"} emailed.`);
      } else setMsg(data.error ?? "That didn’t work. Refresh to see where it got to before trying again.");
    } catch {
      setMsg("We lost the connection. Refresh to see where it got to before trying again.");
    }
    setBusy(false);
  }

  return (
    <div style={{ padding: "14px 18px", borderTop: `1.5px solid ${INK}`, fontSize: 13.5, lineHeight: 1.45 }}>
      {!done && (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={{ ...pill(choice === "on"), opacity: soon && !saidOn ? 1 : 0.4 }} disabled={!soon || saidOn} onClick={() => setChoice("on")}>{saidOn ? "TOLD: IT’S ON ✓" : "IT’S ON"}</button>
            <button style={pill(choice === "off")} onClick={() => setChoice("off")}>CALL IT OFF</button>
            <button style={pill(choice === "moved")} onClick={() => setChoice("moved")}>MOVE IT</button>
          </div>
          {!soon && <p style={{ margin: "10px 0 0", color: "rgba(20,17,15,.6)" }}>You can say it&rsquo;s on from the day before.</p>}
          {choice === "moved" && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              <input type="date" aria-label="New date" value={date} onChange={(e) => setDate(e.target.value)} style={field} />
              <input type="time" aria-label="New start time" value={time} onChange={(e) => setTime(e.target.value)} style={field} />
            </div>
          )}
          {what && <p style={{ margin: "12px 0" }}>{what}</p>}
          {choice && (
            <button onClick={send} disabled={busy || (choice === "moved" && !newISO)} style={{ ...pill(true), opacity: busy || (choice === "moved" && !newISO) ? 0.5 : 1 }}>
              {busy ? "SENDING…" : choice === "on" ? "TELL EVERYONE IT’S ON" : choice === "off" ? "CALL IT OFF AND TELL EVERYONE" : "MOVE IT AND TELL EVERYONE"}
            </button>
          )}
        </>
      )}
      {msg && <p role="status" style={{ margin: "12px 0 0", fontWeight: 700 }}>{msg}</p>}
      {done && <button onClick={onDone} style={{ ...pill(), marginTop: 12 }}>REFRESH</button>}
    </div>
  );
}
