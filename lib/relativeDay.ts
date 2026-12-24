import { longDay } from "@/lib/popup";

const nzDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(d);

/** "today", "tomorrow", or "Saturday 30 January", by the calendar in New Zealand. */
export function relativeDay(startsAt: string | Date, now: Date = new Date()): string {
  const days = Math.round((Date.parse(nzDate(new Date(startsAt))) - Date.parse(nzDate(now))) / 86_400_000);
  return days === 0 ? "today" : days === 1 ? "tomorrow" : longDay(startsAt);
}
