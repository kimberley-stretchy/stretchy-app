"use client";

import Link from "next/link";
import SMark from "@/components/SMark";

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-cream pb-20">
      <nav className="flex items-center justify-between px-4 py-4 max-w-lg mx-auto">
        <Link href="/home" className="text-ink"><SMark size={28} /></Link>
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-muted">Privacy</p>
        <Link href="/home" className="text-muted hover:text-ink text-lg transition-colors">×</Link>
      </nav>

      <div className="px-4 max-w-lg mx-auto space-y-6">
        <div>
          <h1 className="font-display font-bold text-ink mb-1" style={{ fontSize: "36px", letterSpacing: "-0.03em" }}>
            Privacy policy
          </h1>
          <p className="font-mono text-xs text-muted uppercase tracking-widest">NZ Privacy Act 2020 · Last updated December 2026</p>
        </div>

        <div className="bg-white rounded-card border-2 border-ink p-5 space-y-4 text-sm text-ink leading-relaxed">
          <div>
            <h2 className="font-bold mb-2">What we collect</h2>
            <ul className="text-muted space-y-1 list-disc pl-4">
              <li>Name, email, mobile number</li>
              <li>Neighbourhood and movement preferences</li>
              <li>Payment method (held securely by Stripe — we never see or store your card number)</li>
              <li>Session holds and ratings</li>
              <li>Anything you tell us under &ldquo;moving with care&rdquo; — an optional note about an injury, pregnancy, surgery, or anything else you&rsquo;d like your teacher and GEM to know</li>
              <li>If you switch on <a href="#buddy" className="font-bold text-ink underline">Buddy Me Up</a>: your optional Say hello line, and who you&rsquo;re matched with</li>
              <li>If you open a mate&rsquo;s invite link: which link it was, so we can count it if you book</li>
              <li>If you <a href="#shout" className="font-bold text-ink underline">shout a mate</a> a place: their first name, their email (only if you ask us to email them), and any note you add</li>
              <li>If you claim a place someone has gifted or shouted you: the name and email you give us, and which session it&rsquo;s for</li>
              <li>If you join the waitlist for a full session: that you&rsquo;re waiting, and which session it&rsquo;s for. We only use it to email you about that session, and delete it when you get a place, leave the waitlist, or the session has been</li>
              <li>If you tap 👍 or 👎 on one of our emails: which email it was and your answer, with no name or email attached</li>
              <li>Usage data (which sessions you view, when you log in)</li>
              <li>If you teach or GEM for us: your qualifications, First Aid training status, availability, and banking details for payouts</li>
            </ul>
          </div>

          <div>
            <h2 className="font-bold mb-2">Why we collect it</h2>
            <ul className="text-muted space-y-1 list-disc pl-4">
              <li>To match you with sessions near you</li>
              <li>To process holds and payments</li>
              <li>To send confirmations, updates, and receipts</li>
              <li>To keep everyone moving with care — your teacher and the GEM on the day see your care note. Stretchy HQ can also see it, at our discretion — for example, to help sort out a safety concern</li>
              <li>To improve Stretchy and fix problems</li>
            </ul>
          </div>

          <div>
            <h2 className="font-bold mb-2">Who we share it with</h2>
            <ul className="text-muted space-y-1 list-disc pl-4">
              <li><strong>Stripe</strong> — payment processing (stripe.com/privacy)</li>
              <li><strong>Supabase</strong> — database hosting (supabase.com/privacy)</li>
              <li><strong>Resend</strong> — transactional email (resend.com/privacy)</li>
              <li><strong>Vercel</strong> — app hosting (vercel.com/legal/privacy-policy)</li>
              <li><strong>Google</strong> — if you choose to sign in with your Google account, or once Google Calendar sync is switched on for your sessions</li>
              <li><strong>Your teacher and GEM</strong> — your first name, any care note, and who you&rsquo;re buddied up with if you switch on Buddy Me Up, for sessions you hold a place in</li>
              <li><strong>Your buddy or buddy group</strong> — only if you switch on Buddy Me Up for a session: your first name and Say hello line, nothing else</li>
              <li><strong>The mate who invited you</strong> — they see how many people joined through their link, never who</li>
              <li><strong>The mate who shouted you a place</strong> — we tell them when you claim it, or if you let them know you can&rsquo;t make it, using your first name only</li>
              <li><strong>The mate you shouted</strong> — they see your first name and any note you add, never what you paid</li>
              <li><strong>The caf&eacute; at a pop-up</strong> — for pop-ups where your drink is included (like Stretchy at Kinship), we send the caf&eacute; your first name on the morning so they know who&rsquo;s on the coffee tab. That&rsquo;s all they get, and we ask them to delete it after the day</li>
            </ul>
            <p className="text-muted mt-2">We do not knowingly sell your data, and we do not use it for advertising.</p>
            <p className="text-muted mt-2">Some of the services above store data outside New Zealand. We choose providers who meet strong privacy and security standards wherever they&rsquo;re based, in line with our obligations under the Privacy Act around sending information overseas.</p>
          </div>

          <div>
            <h2 className="font-bold mb-2">Care &amp; health notes</h2>
            <p className="text-muted">Anything you share with us under &ldquo;moving with care&rdquo; is treated as sensitive. It&rsquo;s visible to your teacher and the GEM running your session, and Stretchy HQ can also see it at our discretion — for example, to help resolve a safety concern. It&rsquo;s protected by database-level access controls, and you can edit or remove it at any time. We are not a medical service, and this note isn&rsquo;t medical advice. It&rsquo;s ultimately up to you to move within your own limits, and to seek professional medical, health or wellness advice where you need it.</p>
          </div>

          <div id="buddy" className="scroll-mt-6">
            <h2 className="font-bold mb-2">Buddy Me Up</h2>
            <p className="text-muted">Buddy Me Up is optional and off unless you switch it on, one session at a time. When the session goes ahead, we match you with one or a few others who switched it on too. We only share your first name and your Say hello line with them. We never share your surname, email, phone number or care note. Your teacher, your GEM and Stretchy HQ can see who&rsquo;s buddied up, so they can help you find each other on the day. Your Say hello line can&rsquo;t include phone numbers, emails or social handles: swap those in person if you like. Your Say hello line and match are deleted one week after the session (or straight away if it&rsquo;s called off). You can switch it off any time before joining closes. Buddy Me Up is for over-18s.</p>
          </div>

          <div id="shout" className="scroll-mt-6">
            <h2 className="font-bold mb-2">Shout a mate</h2>
            <p className="text-muted">When you shout someone a place, you give us their first name, and their email if you&rsquo;d like us to send it to them. Only give us their email if they know it&rsquo;s coming, or won&rsquo;t mind one email from us. We use it to send them their place, and nothing else: one email, never our newsletter. If they claim it, they become a Stretchy member like anyone else. If they don&rsquo;t, we don&rsquo;t contact them again. Their email and your note are deleted one week after the session. We keep the payment record, like any payment.</p>
          </div>

          <div id="cookies" className="scroll-mt-6">
            <h2 className="font-bold mb-2">Cookies 🍪</h2>
            <p className="text-muted">The short version: we only use the essentials. No ads, no analytics, no following you around the internet.</p>
            <p className="text-muted mt-2">Cookies are tiny files a website pops on your device so it can remember you. Here&rsquo;s everything Stretchy uses:</p>
            <ul className="text-muted space-y-1 list-disc pl-4 mt-2">
              <li><strong>Keeping you logged in</strong> — when you sign in, a cookie remembers it&rsquo;s you so you don&rsquo;t have to log in on every page. It&rsquo;s cleared when you log out.</li>
              <li><strong>Keeping payments safe</strong> — when you hold a place or add a card, our payment provider Stripe sets its own cookies to process your payment securely and help stop fraud (stripe.com/privacy).</li>
              <li><strong>Remembering little things</strong> — your browser&rsquo;s local storage notes that you&rsquo;ve closed a pop-up or this cookie note, and which Stretchy suggestions you&rsquo;ve voted for. This stays on your device and isn&rsquo;t sent to us.</li>
              <li><strong>Remembering who invited you</strong> — if you open a mate&rsquo;s invite link, a cookie keeps their link code for 30 days. If you hold your first place in that time, we count it towards their invites. It&rsquo;s never used for ads or tracking.</li>
              <li><strong>Signing in with Google</strong> — only if you choose that option, Google sets its own cookies while it signs you in.</li>
              <li><strong>Fonts</strong> — our typefaces load from Google Fonts. That means Google sees your device&rsquo;s IP address to deliver them, but no cookies are set.</li>
            </ul>
            <p className="text-muted mt-2"><strong>What we don&rsquo;t use:</strong> analytics cookies, advertising cookies, or social media tracking pixels.</p>
            <p className="text-muted mt-2"><strong>Your choices:</strong> you can block or delete cookies any time in your browser settings. If you block the essential ones, logging in and booking won&rsquo;t work — but you can still browse what&rsquo;s on. Because everything we use is needed to run Stretchy, there&rsquo;s nothing to opt in or out of. If we ever add analytics or marketing cookies, we&rsquo;ll ask you first and update this section.</p>
          </div>

          <div>
            <h2 className="font-bold mb-2">Marketing emails</h2>
            <p className="text-muted">Booking confirmations, receipts, and session updates aren&rsquo;t marketing — we&rsquo;ll always send you those, they&rsquo;re part of running your booking, and they&rsquo;re not something you can opt out of while you have an upcoming session. If we send marketing emails (like newsletters or offers), that&rsquo;s separate: we&rsquo;ll only do that with your clear opt-in, and every marketing email has a one-click unsubscribe. We don&rsquo;t currently send SMS messages.</p>
          </div>

          <div>
            <h2 className="font-bold mb-2">How long we keep your information</h2>
            <ul className="text-muted space-y-1 list-disc pl-4">
              <li>Payment and financial records: 7 years, as required under New Zealand&rsquo;s tax record-keeping rules (Tax Administration Act 1994)</li>
              <li>Your account details: for as long as your account is active. If you delete your account, your name and contact details are removed</li>
              <li>Your booking history (which sessions you came to): kept so we can see how Stretchy is growing year on year, like how many people come and come back. If you delete your account, it&rsquo;s kept without your name or details, as numbers only</li>
              <li>Buddy Me Up (Say hello lines and matches): deleted one week after the session</li>
              <li>Gifted and shouted places: emails given for a place are only used for that place, never added to our newsletter. When you shout a mate, their email and your note are deleted one week after the session</li>
              <li>Email 👍 / 👎 answers: kept as counts only, with no name or email</li>
              <li>Care notes: kept only as long as they&rsquo;re useful for your safety in sessions, and removed sooner if you ask us to</li>
              <li>You can ask us to delete your information at any time, and we will, unless we&rsquo;re required to keep something (like financial records, for tax purposes)</li>
            </ul>
          </div>

          <div>
            <h2 className="font-bold mb-2">Your rights</h2>
            <p className="text-muted">You can ask to see, correct, or delete your personal information at any time — email <a href="mailto:kimberley@stretchyyoga.co.nz" className="font-bold text-ink">kimberley@stretchyyoga.co.nz</a> and we&rsquo;ll respond within 20 working days, as required under the NZ Privacy Act 2020. If you&rsquo;re not happy with our response, you can complain to New Zealand&rsquo;s Office of the Privacy Commissioner.</p>
          </div>

          <div id="australia" className="scroll-mt-6">
            <h2 className="font-bold mb-2">If you&rsquo;re in Australia</h2>
            <p className="text-muted">When you join the Stretchy Australia waitlist, we collect your name, email and the answers you choose to give. We use them only to plan and tell you about Stretchy in Australia. We handle your information in line with the Australian Privacy Principles as well as the New Zealand Privacy Act 2020. To see, correct or delete your details, email <a href="mailto:kimberley@stretchyyoga.co.nz" className="font-bold text-ink">kimberley@stretchyyoga.co.nz</a>.</p>
          </div>

          <div>
            <h2 className="font-bold mb-2">If something goes wrong</h2>
            <p className="text-muted">If we ever have a privacy breach that&rsquo;s likely to cause you serious harm, we&rsquo;ll tell you and the Privacy Commissioner as soon as we reasonably can, as required by law.</p>
          </div>

          <div>
            <h2 className="font-bold mb-2">Under 18s</h2>
            <p className="text-muted">Stretchy is for adults 18 and over. If you&rsquo;re under 18, you can only join a Stretchy session if you&rsquo;re accompanied by a paying parent or legal guardian who attends the session with you — a guardian&rsquo;s permission alone isn&rsquo;t enough, they need to be there and to have paid for you. This doesn&rsquo;t apply to any session or event we specifically host for children or teens — those will always be clearly marketed as such, with their own age guidance. Buddy Me Up is for over-18s only. Some sessions are held at licensed venues (like bars or restaurants) — those venues have their own rules about where under-18s can go on the premises, even with a guardian present, and those rules apply on top of ours.</p>
          </div>

          <div>
            <h2 className="font-bold mb-2">Contact</h2>
            <p className="text-muted">Privacy Officer: Kimberley Torrie<br />
            <a href="mailto:kimberley@stretchyyoga.co.nz" className="font-bold text-ink">kimberley@stretchyyoga.co.nz</a><br />
            stretchyyoga.co.nz</p>
          </div>
        </div>
      </div>
    </main>
  );
}
