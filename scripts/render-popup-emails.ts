// Writes the pop-up weather, names and waitlist emails to
// docs/kinship-emails/all.html so they can be read side by side. Sends nothing.
// Run: npx tsx scripts/render-popup-emails.ts
import { writeFileSync } from "fs";

// Pinned to the evening before, so the words say "tomorrow".
const real = Date;
let clock = Date.parse("2027-01-29T05:00:00Z");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
globalThis.Date = class extends real { constructor(...a: any[]) { super(...((a.length ? a : [clock]) as [])); } static now() { return clock; } } as any;

async function main() {
  const { renderAttendeeEmail } = await import("../lib/attendeeEmailTemplates");
  const { renderVenueWeather, renderNamesEmail } = await import("../lib/notifyVenue");
  const START = "2027-01-29T18:15:00Z", NEW = "2027-02-05T18:15:00Z";
  const popup = { price: 30, freeCancelHours: 24, drink: "coffee, matcha or tea", venueShort: "Kinship", outdoors: true, intro: "Outdoor yoga on the lawn at Kinship Takapuna" };
  const base = { to: "you@example.com", name: "Sam", sessionTitle: "Kinship pop-up · Takapuna", date: "", sessionId: "preview", startsAt: START, durationMins: 60, maxAttendees: 20, venue: "Kinship Coffee", locationAddress: "Lake Road, Takapuna", socialStretchVenue: "Kinship", teacherName: "Allie Kennedy", gemName: "Kimberley", teacherStyle: "Yoga", styleLine: "Vinyasa yoga", level: "all levels", bringTitle: "Your mat, water, sunscreen", bringNote: "A towel underneath your mat helps on the grass.", popup, leaveToken: "preview" };
  const s = { id: "preview", title: base.sessionTitle, starts_at: START, ends_at: "2027-01-29T19:15:00Z", max_attendees: 20, location_name: base.venue, location_address: base.locationAddress, social_stretch_venue: "Kinship", popup };
  const moved = { ...s, starts_at: NEW, ends_at: "2027-02-05T19:15:00Z" };
  const out: [string, { subject: string; html: string }][] = [
    ["Everyone booked · it's on", renderAttendeeEmail("weather_on", base)],
    ["Everyone booked · called off", renderAttendeeEmail("weather_off", base)],
    ["Everyone booked · moved", renderAttendeeEmail("weather_moved", { ...base, startsAt: NEW, movedFrom: START })],
    ["Kinship · it's on", renderVenueWeather(s, "on", START, 14)],
    ["Kinship · called off", renderVenueWeather(s, "off", START, 14)],
    ["Kinship · moved", renderVenueWeather(moved, "moved", START, 14)],
  ];
  clock = Date.parse("2027-01-29T17:50:00Z");
  out.push(["Kinship · first names, on the morning", renderNamesEmail(s, 5, ["Alex", "Priya", "Sam + 1 mate", "Tane"])]);
  clock = Date.parse("2027-01-20T00:00:00Z");
  out.push(["Waitlist · joined", renderAttendeeEmail("waitlist_joined", base)], ["Waitlist · a place opened", renderAttendeeEmail("waitlist_place_open", base)]);
  writeFileSync("docs/kinship-emails/all.html", `<!doctype html><meta charset="utf-8"><title>Kinship emails</title><body style="margin:0;padding:20px;background:#ddd;font-family:system-ui;display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start">${out.map(([n, e]) => `<section style="width:390px;max-width:100%"><p style="margin:0 0 8px;font-size:13px"><strong>${n}</strong><br>Subject: ${e.subject}</p>${e.html}</section>`).join("")}</body>`);
  out.forEach(([n, e]) => console.log(`${n}: ${e.subject}`));
}
main();
