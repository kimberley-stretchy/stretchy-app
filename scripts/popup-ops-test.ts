// Weather call, names list and waitlist for pop-ups, against a pretend
// database, pretend Stripe and pretend email. Touches nothing real.
// Run: npx tsx scripts/popup-ops-test.ts
process.env.RESEND_API_KEY = "re_test_fake";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.STRIPE_SECRET_KEY;

type Mail = { to: string; subject: string; html: string; attachments?: unknown[] };
let mail: Mail[] = [];
let mailDown = false;
globalThis.fetch = (async (url: unknown, init?: { body?: string }) => {
  const u = String(url instanceof Request ? url.url : url);
  if (!u.includes("api.resend.com")) throw new Error(`Test tried to reach ${u}`);
  if (mailDown) return new Response(JSON.stringify({ name: "application_error", message: "down" }), { status: 500 });
  const b = JSON.parse(init?.body ?? "{}");
  for (const m of Array.isArray(b) ? b : [b]) mail.push({ ...m, to: String(m.to) });
  return new Response(JSON.stringify(Array.isArray(b) ? { data: b.map(() => ({ id: "x" })) } : { id: "x" }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

/* eslint-disable @typescript-eslint/no-explicit-any */
type R = Record<string, any>;
let db: Record<string, R[]> = {};
let seq = 0;
const same = (a: any, b: any) => a === b || (typeof a === "string" && typeof b === "string" && /^\d{4}-/.test(a) && Date.parse(a) === Date.parse(b));
function from(table: string) {
  const f: ((r: R) => boolean)[] = [];
  let op: "select" | "update" | "delete" | "insert" = "select";
  let patch: any = null;
  const val = (r: R, c: string) => (c.includes("->>") ? r[c.split("->>")[0]]?.[c.split("->>")[1]] : r[c]) ?? null;
  const run = () => {
    const rows = (db[table] ??= []);
    if (op === "insert") {
      const n = { id: `id${++seq}`, created_at: new Date().toISOString(), ...patch };
      if (table === "session_waitlist" && rows.some((r) => r.session_id === n.session_id && r.user_id === n.user_id)) return { data: null, error: { code: "23505" } };
      rows.push(n);
      return { data: [n], error: null };
    }
    const hit = rows.filter((r) => f.every((x) => x(r)));
    if (op === "update") hit.forEach((r) => Object.assign(r, patch));
    if (op === "delete") db[table] = rows.filter((r) => !hit.includes(r));
    return { data: hit.map((r) => ({ ...r })), error: null, count: hit.length };
  };
  const one = () => { const x = run(); return Promise.resolve({ ...x, data: x.data?.[0] ?? null }); };
  const q: any = {
    select: () => q, order: () => q, limit: () => q,
    update: (p: R) => ((op = "update"), (patch = p), q), insert: (p: R) => ((op = "insert"), (patch = p), q), delete: () => ((op = "delete"), q),
    eq: (c: string, v: any) => (f.push((r) => same(val(r, c), v)), q),
    in: (c: string, v: any[]) => (f.push((r) => v.includes(val(r, c))), q),
    is: (c: string, v: any) => (f.push((r) => val(r, c) === v), q),
    not: (c: string, _o: string, v: any) => (f.push((r) => val(r, c) !== v), q),
    gt: (c: string, v: string) => (f.push((r) => Date.parse(val(r, c)) > Date.parse(v)), q),
    lte: (c: string, v: string) => (f.push((r) => Date.parse(val(r, c)) <= Date.parse(v)), q),
    or: (s: string) => { if (!s.startsWith("weather_call.is.null")) throw new Error(s); f.push((r) => r.weather_call?.call !== "on"); return q; },
    single: one, maybeSingle: one,
    then: (a: any, b: any) => Promise.resolve(run()).then(a, b),
  };
  return q;
}
const admin = { from } as any;

const cancelled: string[] = [];
const stripe = {
  paymentIntents: {
    cancel: async (id: string) => { if (id === "pi_stuck") throw new Error("nope"); if (id === "pi_gone") throw new Error("already"); cancelled.push(id); return {}; },
    retrieve: async (id: string) => ({ status: id === "pi_gone" ? "canceled" : "requires_capture" }),
  },
} as any;

let fails = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) fails++; };
const H = 3600_000;

// Sat 30 Jan 2027, 7:15am NZ (18:15 UTC the day before); the call is Friday 6pm.
const START = "2027-01-29T18:15:00.000Z";
const FRI6 = new Date("2027-01-29T05:00:00.000Z");
function setUp(over: R = {}) {
  mail = []; cancelled.length = 0; mailDown = false;
  db = {
    sessions: [{ id: "s1", title: "Kinship pop-up · Takapuna", starts_at: START, ends_at: "2027-01-29T19:15:00.000Z", duration_mins: 60, state: "confirmed", is_draft: false, max_attendees: 20, min_attendees: 20, cost_base: 0, revenue_target: 600, location_name: "Kinship Coffee", location_address: "Lake Road, Takapuna", social_stretch_venue: "Kinship", description: "Vinyasa · all levels", movement_type: "yoga", venue_email: "cafe@example.com", confirmed_headcount: 5, confirmed_at: START, weather_call: null, names_sent_at: null, host_id: null, gem_host_id: null,
      popup: { price: 30, freeCancelHours: 24, drink: "coffee, matcha or tea", venueShort: "Kinship", outdoors: true, intro: "Outdoor yoga on the lawn at Kinship" }, ...over }],
    holds: [
      { id: "h1", session_id: "s1", user_id: "u1", state: "active", quantity: 1, stripe_pi_id: "pi_1", card_failed_at: null },
      { id: "h2", session_id: "s1", user_id: "u2", state: "active", quantity: 3, stripe_pi_id: "pi_gone", card_failed_at: START },
      { id: "h3", session_id: "s1", user_id: null, state: "active", quantity: 1, stripe_pi_id: null, shout_id: "sh1" },
    ],
    shouts: [{ id: "sh1", session_id: "s1", giver_user_id: "u1", recipient_name: "Remi", state: "paid", amount_cents: 3000, hold_id: "h3", code: "abcdefgh23", deliver: "link", claimed_user_id: null }],
    attendees: [{ auth_user_id: "u1", name: "Ana Test", email: "u1@example.com" }, { auth_user_id: "u2", name: "bo@example.com", email: "u2@example.com" }, { auth_user_id: "u3", name: "Cy Test", email: "u3@example.com" }, { auth_user_id: "u4", name: "Di", email: "u4@example.com" }],
    session_waitlist: [], portal_locations: [], hosts: [], push_subscriptions: [], session_interest: [],
  };
}
const S = () => db.sessions[0];
const to = (e: string) => mail.filter((m) => m.to === e);

async function main() {
  // The emails say "today / tomorrow" by the real clock, so pin it.
  const real = Date;
  let clock = FRI6.getTime();
  globalThis.Date = class extends real { constructor(...a: any[]) { super(...((a.length ? a : [clock]) as [])); } static now() { return clock; } } as any;

  const { makeWeatherCall } = await import("../lib/weatherCall");
  const { sendNamesList, sendDueNamesLists, namesList } = await import("../lib/notifyVenue");
  const { joinWaitlist, syncWaitlist, leaveWaitlistByToken } = await import("../lib/waitlist");
  const { nzToISO } = await import("../components/hq/WeatherPanel");
  const go = (c: any, d?: string, now = FRI6) => makeWeatherCall(admin, stripe, "s1", c, d, now);

  console.log("\nWeather: on");
  setUp();
  let r: any = await go("on");
  check("goes ahead, 2 people told", r.ok && r.told === 2);
  check("subject says tomorrow", to("u1@example.com")[0]?.subject === "We’re on for tomorrow at Kinship ☀️");
  check("place and time in the words", /7:15am on the lawn at Kinship, Takapuna/.test(to("u1@example.com")[0].html));
  check("venue told, HQ told", to("cafe@example.com").length === 1 && mail.some((m) => m.subject.startsWith("Weather call:")));
  check("cards and places untouched", cancelled.length === 0 && db.holds.every((h) => h.state === "active") && S().state === "confirmed");
  const n = mail.length; r = await go("on");
  check("a second tap sends nothing", "error" in r && mail.length === n);
  r = await go("off");
  check("can still be called off after saying it's on", r.ok);
  setUp(); r = await go("on", undefined, new real(Date.parse(START) - 60 * H));
  check("can't say it's on days ahead", "error" in r && mail.length === 0);

  console.log("\nWeather: called off");
  setUp(); r = await go("off");
  check("cancelled, places released", S().state === "cancelled" && db.holds.every((h) => h.state === "released"));
  check("pending amount let go", cancelled.includes("pi_1"));
  check("subject", to("u2@example.com")[0]?.subject === "Tomorrow at Kinship is called off");
  check("says they won't be charged", to("u2@example.com")[0].html.includes("you won’t be charged"));
  check("never mentions a minimum", !mail.some((m) => /minimum|people-powered/i.test(m.html)));
  check("shout giver gets re-book or refund", to("u1@example.com").some((m) => m.html.includes("Refund me")));
  const n2 = mail.length; r = await go("off");
  check("a second tap sends nothing", "error" in r && mail.length === n2);
  setUp(); db.holds[0].stripe_pi_id = "pi_stuck"; await go("off");
  check("Stripe refuses: HQ is told which one, session still off", mail.some((m) => m.html.includes("pi_stuck")) && S().state === "cancelled");
  setUp({ state: "locked" }); r = await go("off");
  check("already charged: refused", "error" in r && mail.length === 0);
  setUp(); r = await go("off", undefined, new real(Date.parse(START) - 20 * 60_000));
  check("inside 30 minutes: refused", "error" in r && S().state === "confirmed");

  console.log("\nWeather: moved");
  const NEW = nzToISO("2027-02-06", "07:15")!;
  check("7:15am NZ worked out right in summer", NEW === "2027-02-05T18:15:00.000Z");
  check("…and in winter", nzToISO("2027-07-03", "07:15") === "2027-07-02T19:15:00.000Z");
  setUp({ names_sent_at: START }); r = await go("moved", NEW);
  check("new date, open again, still 60 minutes", S().starts_at === NEW && S().state === "open" && Date.parse(S().ends_at) - Date.parse(S().starts_at) === H);
  check("countdown starts again", S().confirmed_headcount === null && S().confirmed_at === null && S().names_sent_at === null);
  check("everyone keeps their place, cards cleared for a new check", db.holds.every((h) => h.state === "active" && !h.stripe_pi_id && !h.card_failed_at));
  const mv = to("u2@example.com")[0];
  check("subject", mv?.subject === "Tomorrow at Kinship is moving to Saturday 6 February");
  check("free to cancel, with a button", mv.html.includes("you can cancel for free") && mv.html.includes("Cancel my places"));
  check("unclaimed shout: giver told about Remi's place", to("u1@example.com").some((m) => m.html.includes("Remi’s place is saved")));
  check("venue gets the new calendar hold, and not twice", to("cafe@example.com").length === 1 && !!to("cafe@example.com")[0].attachments?.length && S().venue_invited_email === "cafe@example.com");
  setUp(); db.holds[0].stripe_pi_id = "pi_stuck"; await go("moved", NEW);
  check("a stuck amount stays on record for the 36-hour check", db.holds[0].stripe_pi_id === "pi_stuck");
  setUp(); r = await go("moved", new real(FRI6.getTime() + 30 * H).toISOString());
  check("too soon: refused, nothing changed", "error" in r && S().starts_at === START && mail.length === 0);
  setUp({ popup: { price: 30 } }); r = await go("off");
  check("indoor pop-up: refused", "error" in r);
  setUp(); delete S().weather_call; r = await go("off");
  check("before the database change: refused, nothing changed", "error" in r && S().state === "confirmed");

  console.log("\nNames list");
  clock = Date.parse(START) - 25 * 60_000; // 6:50am on the day
  const day = new real(clock);
  setUp({ state: "locked" }); db.holds[0].state = "charged"; db.holds.push({ id: "h9", session_id: "s1", user_id: "u3", state: "released", quantity: 1 });
  check("sent by itself once joining closes", (await sendDueNamesLists(admin, day)) === 1);
  const nm = to("cafe@example.com")[0];
  check("subject has the coffee count", nm?.subject === "Stretchy at Kinship today: 5 coffees");
  check("first names only, no surnames or emails", nm.html.includes(">Ana<") && !/Test|u1@|u2@|bo@/.test(nm.html));
  check("someone who cancelled isn't on it", !nm.html.includes("Cy"));
  check("not sent twice", (await sendDueNamesLists(admin, day)) === 0);
  setUp({ state: "locked", names_sent_at: new real(clock - 2 * H).toISOString() });
  check("sent earlier by HQ: the final list still goes", (await sendDueNamesLists(admin, day)) === 1);
  setUp({ state: "cancelled" });
  check("called off: never sent", (await sendDueNamesLists(admin, day)) === 0 && "error" in (await sendNamesList(admin, "s1", day)));
  setUp(); check("not before the day", "error" in (await sendNamesList(admin, "s1", FRI6)) && mail.length === 0);
  setUp({ state: "locked" }); mailDown = true; await sendDueNamesLists(admin, day);
  check("email down: tries again next time", S().names_sent_at === null);
  check("counts mates and unclaimed places", JSON.stringify(namesList([{ user_id: "a", quantity: 3 }, { user_id: null, quantity: 1 }], new Map([["a", "Sam Lee"]]))) === JSON.stringify({ places: 4, lines: ["Sam + 2 mates", "+ 1 more, name to come"] }));

  console.log("\nWaitlist");
  clock = Date.parse(START) - 72 * H;
  const now = new real(clock);
  setUp({ state: "open", max_attendees: 5 });
  check("full: can join", "ok" in (await joinWaitlist(admin, "s1", "u3", now)));
  check("joined email", to("u3@example.com")[0]?.subject === "You’re on the waitlist: Kinship, Sat 30 Jan");
  await joinWaitlist(admin, "s1", "u3", now);
  check("joining twice: one row, one email", db.session_waitlist.length === 1 && mail.length === 1);
  check("someone with a place can't join", "error" in (await joinWaitlist(admin, "s1", "u1", now)));
  await joinWaitlist(admin, "s1", "u4", now); mail = [];
  check("still full: nobody emailed", (await syncWaitlist(admin, "s1", now)) === 0 && mail.length === 0);
  db.holds[0].state = "released";
  check("a place opens: both told", (await syncWaitlist(admin, "s1", now)) === 2 && mail.length === 2);
  check("place-open email", mail[0].subject === "A place just opened up at Kinship, Sat 30 Jan" && mail[0].html.includes("Free to cancel up to 24 hours before") && mail[0].html.includes("/waitlist/leave/"));
  check("checked again: not emailed twice", (await syncWaitlist(admin, "s1", now)) === 0 && mail.length === 2);
  db.holds.push({ id: "h5", session_id: "s1", user_id: "u3", state: "active", quantity: 1 }); mail = [];
  await syncWaitlist(admin, "s1", now);
  check("got a place: off the list, the other still waiting", db.session_waitlist.length === 1 && db.session_waitlist[0].user_id === "u4");
  db.holds[1].state = "released";
  check("another place: told again", (await syncWaitlist(admin, "s1", now)) === 1 && to("u4@example.com").length === 1);
  await leaveWaitlistByToken(admin, db.session_waitlist[0].leave_token);
  check("leave link works", db.session_waitlist.length === 0);
  check("room left: told to hold a place instead", "error" in (await joinWaitlist(admin, "s1", "u4", now)));
  setUp({ state: "cancelled" }); db.session_waitlist = [{ id: "w", session_id: "s1", user_id: "u3", notified_at: null }];
  await syncWaitlist(admin, "s1", now);
  check("called off: list cleared, no email", db.session_waitlist.length === 0 && mail.length === 0);

  console.log(fails ? `\n${fails} failed` : "\nAll passed");
  process.exit(fails ? 1 : 0);
}
main();
