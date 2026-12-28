# Stretchy word list (customer-facing copy)

Use these words on every screen, email, push notification and error message. Final version agreed with Kimberley, 12 Oct 2026. Final charge moved from 2 hrs to 30 mins out, 18 Nov 2026.

## Always going ahead (until end of February 2027)
Agreed with Kimberley, 2 Dec 2026. Every session starting before 1 March 2027 goes ahead whatever the numbers (`lib/alwaysOn.ts`). The minimum still sets the price: once it's reached, our session costs are covered and the price drops for everyone. Everything below this section is the usual system, kept for when numbers are higher. It comes back on its own for sessions from 1 March 2027.

| Step | Say |
|---|---|
| 01 · Now | **Hold your place.** "The most you'll ever pay. Free to cancel up to 36 hours out. Once we cover our session costs, the price starts to split between everyone." |
| 02 · 36 hrs → 30 mins out | **Going ahead. Still room to join.** "No free cancelling from here. Once we've covered our session costs, watch the price drop as more people join. Move the price, move together." |
| 03 · 30 mins out | **Final price charged.** "Joining closes and we charge your card the final price. The more who joined, the less it is. Never more than the max price shown." |
| 04 · On the day | **Move, then the Social Stretch.** "Your teacher guides the practice, our Good Energy Managers bring the vibes. Then coffee after, pay your own way." |

- Timing rows (session pages, emails): up to 36 hrs out "Free to cancel up to 36 hours out. There's room for more, so rally the mates!" · 36 hrs → 30 mins out "More people can join. Once we've covered our session costs, the price drops for everyone. No free cancelling from here."
- Price line: **"Once we've covered our session costs, the price drops for everyone."** Short: **"Drops once we've covered our session costs."**
- Headcount: site cards "Going ahead ✓ · 12 more people, then the price drops"; emails just "12 more people, then the price drops" (people never knew it might not go ahead). Never "10 more to go ahead".
- Emails: thank people for holding their place; never "It's going ahead" or 🎉 (Kimberley, 2 Dec 2026). 36 hrs out email: "Thanks for holding your place." + numbers so far + "Once we've hit our session numbers, the price begins to split between everyone. So share it far and wide, because Stretchy is better together." No "Not enough people? You pay nothing."
- **Only say the price dropped when it did** (Kimberley, 28 Dec 2026). A session can go ahead under its minimum, and then everyone pays the max price.
  - 36 hrs out, not dropped: "We haven't hit our session numbers yet, so the price hasn't dropped. Once we do, it begins to split between everyone." · dropped: "14 of us are moving together so far, so the price has dropped to $20.27 each."
  - Final price, not dropped: "We didn't quite hit the numbers for the price to drop this time, so your final price is the max price shown, and not a cent more." · dropped: "14 of us are moving together this morning, so the price dropped for everyone."
- Don't say: "drops as more people join" on its own (used until 27 Nov 2026), "base costs", "minimum viable session", "paid for".

## The three moments
- **Up to 36 hrs out:** Free to cancel. "If we get {min} people, we're on. Not enough people? You pay nothing."
- **36 hrs → 30 mins out:** Still room to join. "More people can join and the price keeps dropping. No free cancelling from here."
- **30 mins out:** Final price charged. Joining closes. "Never more than $X."

## Say / don't say
| Moment / thing | Say | Don't say |
|---|---|---|
| Booking button | **Hold my place** | "Hold my place — no charge yet", "$0 today" |
| What you hold | **your place** / **your {n} places** | spot, peeps |
| Up to 36 hrs out | **Free to cancel** | cancellation window, lock-in |
| 36 hrs out | **going ahead** / **called off** · "we're on" / "it's on" | locked in, minimum viable mats |
| 36 hrs → 30 mins out | **Still room to join** · price **keeps dropping** · **No free cancelling from here** | better-er |
| 30 mins out | **Final price charged** · joining closes | locked & loaded, locked in, final price paid |
| Joining closed (still room) | "Joining closed? Just turn up and say kia ora. Speak to the Good Energy Manager at the door, or email kimberley@stretchyyoga.co.nz and we'll sort payment after the fact." | — |
| Full | "This one's full" · "This session is at capacity. We hope to see you at a future Stretchy instead." | "sold out" |
| Top price | **$X max per person** · **never more than $X** | ceiling, current starting price, never more than you saw |
| Card | **We save your card** · at booking: "Nothing is held or charged yet." · from 36 hrs out (it's going ahead): "That's a hold, not a payment." | card authorisation, committed |
| We cancel | **If we ever cancel, you don't pay.** (+ full refund if already charged) | "refunded in full, always" when nothing was charged |
| Headcount | **people** · "10 more to go ahead" · "17 in · still room to join" · "30 max" | peeps, spots to minimum |
| Arriving | **Say kia ora** · meet your teacher, then your GEM | — |
| Emails | "Hey {name}," · sign-off "See you there, The Stretchy team" | — |
| Charity | **Cancer Support NZ**, homepage band only | charity lines anywhere else |
| Meeting people | **Say hello to someone new** (once per screen or email, not more) | — |
| Share line | **"The more who join, the better it gets — the price, the vibes, the community."** | cheaper, "the cheaper it gets" |
| Who it's for | **Every body welcome** | gentle |
| Coming alone | **Come solo, leave with a crew** | — |
| Social Stretch | **coffee and chats** (morning) / **drinks and chats** (evening) | — |
| The three share actions | **Share with a mate** · **Shout a mate** · **Buddy Me Up** (always capitalised like this, and bold where the page allows: it's a named thing. Kimberley, 27 Nov 2026) | Bring a mate, spot, Buddy me up |

## Rules
- **Keep it short.** One idea per line. No line repeats another nearby.
- Labels use "HRS" / "MINS" (UP TO 36 HRS OUT, 30 MINS OUT). Sentences use "hours" / "minutes" ("we'll confirm 36 hours out", "charged 30 minutes before").
- Before 36 hrs out, "never more than $X" uses the price at the minimum. After 36 hrs, the current price.
- Session pages and emails describe the 36 hr / 30 min moments without dates. The exact time only appears in the "you can't cancel now" message.
- Every session detail (times, venue, teacher, GEM, bring list, numbers, prices) is pulled from the session. Hide empty rows, never "TBC".
- "How it works" (`/#how-it-works`) and "Cancellation policy" (`/terms#cancellation`) always open in a new tab with ↗.
- When in doubt about policy, link to `/terms#cancellation`. Don't restate the long reasoning.
- Brand: BN Chubb (display), Space Grotesk (body), JetBrains Mono (labels) on the site. Emails keep the existing `lib/stretchy-email.ts` system.
