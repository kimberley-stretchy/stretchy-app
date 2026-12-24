"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { loadStripe } from "@stripe/stripe-js";
import { requestPushPermission } from "@/lib/push";
import { AO_PRICE_SHORT } from "@/lib/alwaysOn";
import { popupPrice, popupNamesLine, type Popup } from "@/lib/popup";
import { NewTabLink, CANCELLATION_POLICY_HREF } from "@/components/PolicyLinks";
import {
  Elements,
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!);

// Tell HQ what the person was shown when something went wrong (see
// /api/holds/error). Fire-and-forget: it must never get in the way.
function reportBookingError(accessToken: string, body: { sessionId: string; stage: string; message: string; code?: string; quantity: number }) {
  fetch("/api/holds/error", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(body),
  }).catch(() => {});
}

const contactInput: React.CSSProperties = {
  width: "100%", height: 46, borderRadius: 12, padding: "0 14px",
  border: "1.5px solid rgba(26,26,26,0.2)", background: "#FFFFFF", color: "#14110F",
  fontFamily: "'Space Grotesk', system-ui, sans-serif", fontSize: 15, outline: "none", boxSizing: "border-box",
};

const T = {
  black: "#14110F",
  cream: "#F7F0E8",
  yellow: "#FCBB16",
  red: "#C6362E",
};

function CardForm({
  sessionId,
  attendeeId,
  authUserId,
  amountCents,
  mode,
  priceNZD,
  quantity,
  accessToken,
  late,
  ao = false,
  popup = null,
  askName,
  askPhone,
  repricing,
  onClose,
}: {
  sessionId: string;
  attendeeId: string;
  authUserId: string;
  /** What Elements was set up with (payment mode), in cents. */
  amountCents: number;
  /** "setup" = just save the card (before 36 hrs out) · "payment" = hold the amount now. */
  mode: "setup" | "payment";
  priceNZD: number;
  quantity: number;
  accessToken: string;
  late: boolean;
  /** Always going ahead (lib/alwaysOn.ts): no "not enough people" line. */
  ao?: boolean;
  /** Pop-up · set price (lib/popup.ts): one price, no price-drop lines. */
  popup?: Popup | null;
  /** We don't have a real first name for this person yet — ask (required). */
  askName: boolean;
  /** We don't have a mobile for them — offer the field (optional). */
  askPhone: boolean;
  /** The number of places just changed and the price is being updated. */
  repricing: boolean;
  onClose: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState("");
  const [phone, setPhone] = useState("");
  // Stripe's card form loads in a few seconds; pressing before then can't work.
  const [formReady, setFormReady] = useState(false);
  const fail = (stage: string, message: string, code?: string) => {
    setError(message);
    setLoading(false);
    reportBookingError(accessToken, { sessionId, stage, message, code, quantity });
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    if (askName && !firstName.trim()) {
      setError("Pop in your first name so your teacher knows who’s coming.");
      return;
    }
    setLoading(true);
    setError(null);

    // Save their name / mobile first, so a typo is caught before the card step.
    if ((askName && firstName.trim()) || (askPhone && phone.trim())) {
      const contactRes = await fetch("/api/attendees/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
        body: JSON.stringify({ ...(askName ? { name: firstName } : {}), ...(askPhone && phone.trim() ? { phone } : {}) }),
      });
      if (!contactRes.ok) {
        const data = await contactRes.json().catch(() => ({}));
        return fail("details", data.error ?? "Couldn’t save your details. Please try again.");
      }
    }

    // 1. Check the card details first. Nothing exists in Stripe until this
    //    passes, so a half-filled form never leaves an "Incomplete" payment.
    const { error: detailsError } = await elements.submit();
    if (detailsError) return fail("card", detailsError.message ?? "Check your card details and try again.", detailsError.code);

    // 2. Now start the booking: the server creates the SetupIntent (before
    //    36 hrs out: card saved, nothing held) or PaymentIntent (after: the
    //    amount is held), at today's price.
    const startRes = await fetch("/api/holds", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ sessionId, quantity }),
    }).catch(() => null);
    const started = startRes ? await startRes.json().catch(() => ({})) : {};
    if (!startRes || !startRes.ok || !started.clientSecret) return fail("start", started.error ?? "Could not start your booking. Please try again.");
    const paymentIntentId: string = started.setupIntentId ?? started.paymentIntentId;
    // Someone else joined in the last few seconds and the price dropped: hold the new, lower amount.
    if (mode === "payment" && typeof started.amountCents === "number" && started.amountCents !== amountCents) {
      elements.update({ amount: started.amountCents });
      const { error: againError } = await elements.submit();
      if (againError) return fail("card", againError.message ?? "Check your card details and try again.", againError.code);
    }

    // 3. Confirm with the bank.
    const confirmParams = { return_url: `${window.location.origin}/hold/${sessionId}` };
    const { error: stripeError } = mode === "setup"
      ? await stripe.confirmSetup({ elements, clientSecret: started.clientSecret, redirect: "if_required", confirmParams })
      : await stripe.confirmPayment({ elements, clientSecret: started.clientSecret, redirect: "if_required", confirmParams });
    const intentField = mode === "setup" ? "setupIntentId" : "paymentIntentId";

    if (stripeError) {
      console.error("Stripe confirmPayment error:", stripeError);
      const detail = [stripeError.type, stripeError.code].filter(Boolean).join("/");
      fail("bank", `${stripeError.message ?? "Card error — please try again."}${detail ? ` (${detail})` : ""}`, stripeError.decline_code ?? stripeError.code);
      // Tell the person (by email) and HQ. Fire-and-forget: the server checks
      // the payment itself, and never sends more than one pair per half hour.
      fetch("/api/holds/failed", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
        body: JSON.stringify({ [intentField]: paymentIntentId }),
      }).catch(() => {});
      return;
    }

    const res = await fetch("/api/holds", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ sessionId, [intentField]: paymentIntentId, attendeeId, authUserId, quantity }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) return fail("save", data.error ?? "Could not save your hold. Please try again.");

    // Ask for push notifications after successful hold (non-blocking)
    requestPushPermission(accessToken).catch(console.error);

    router.push(`/hold/${sessionId}`);
  }

  return (
    <form onSubmit={handleSubmit}>
      <div style={{
        background: "rgba(255,209,102,0.12)", borderRadius: 12, padding: "12px 16px",
        marginBottom: 20,
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 13, color: "rgba(26,26,26,0.6)" }}>
            {popup ? (quantity > 1 ? `Your ${quantity} places` : "Price") : quantity > 1 ? `Max for your ${quantity} places` : "Max per person"}
          </span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 20, fontWeight: 700, color: "#FCBB16" }}>
            ${(priceNZD * quantity).toFixed(2)} <span style={{ fontSize: 11, color: "rgba(26,26,26,0.4)" }}>incl. GST</span>
          </span>
        </div>
        {popup ? (
          <p style={{ fontSize: 11, color: "rgba(26,26,26,0.45)", marginTop: 4 }}>
            {quantity > 1 ? `${popupPrice(popup)} per person. ` : ""}{popup.drink ? `Your ${popup.drink} is included in your ticket.` : ""}
          </p>
        ) : quantity > 1 && (
          <p style={{ fontSize: 11, color: "rgba(26,26,26,0.45)", marginTop: 4 }}>
            ${priceNZD.toFixed(2)} max per person. {ao ? AO_PRICE_SHORT : "Drops as more people join."}
          </p>
        )}
      </div>

      {(askName || askPhone) && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
          {askName && (
            <input
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="First name"
              autoComplete="given-name"
              aria-label="First name"
              style={contactInput}
            />
          )}
          {askPhone && (
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Mobile (optional)"
              type="tel"
              autoComplete="tel"
              aria-label="Mobile number, optional"
              style={contactInput}
            />
          )}
          <p style={{ fontSize: 12, color: "rgba(26,26,26,0.5)", lineHeight: 1.45, margin: 0 }}>
            {askName && askPhone
              ? "Your name is for your teacher and GEM. Your mobile is only used if we need to reach you on the day."
              : askName
              ? "For your teacher and GEM, so they know who’s coming."
              : "Only used if we need to reach you on the day."}
          </p>
        </div>
      )}

      {/* Stripe's own small print ("…charge your card for future payments in
          accordance with their terms") reads as open-ended. Ours says exactly
          what this card can be charged for. */}
      <PaymentElement options={{ layout: "tabs", terms: { card: "never" } }} onReady={() => setFormReady(true)} />
      {popup ? (
        <p style={{ marginTop: 12, fontSize: 13, color: "rgba(26,26,26,0.6)", lineHeight: 1.5 }}>
          By saving your card, you agree Stretchy can charge it ${(priceNZD * quantity).toFixed(2)} for this booking
          {quantity > 1 ? ` (your ${quantity} places)` : ""}, 30 minutes before the session.
          {popup.outdoors ? " If we call it off for the weather, you don’t pay." : ""}
          {popupNamesLine(popup) ? ` ${popupNamesLine(popup)}` : ""}{" "}
          <NewTabLink href={CANCELLATION_POLICY_HREF}>Cancellation policy</NewTabLink>
        </p>
      ) : (
      <p style={{ marginTop: 12, fontSize: 13, color: "rgba(26,26,26,0.6)", lineHeight: 1.5 }}>
        By saving your card, you agree Stretchy can charge it for this booking: the final price,
        30 minutes before the session, and never more than ${(priceNZD * quantity).toFixed(2)}
        {quantity > 1 ? ` for your ${quantity} places` : ""}.
        {late || ao ? "" : " Not enough people? You pay nothing."}{" "}
        <NewTabLink href={CANCELLATION_POLICY_HREF}>Cancellation policy</NewTabLink>
      </p>
      )}

      {error && (
        <p style={{ marginTop: 12, fontSize: 13, color: T.red, fontWeight: 600 }}>{error}</p>
      )}

      <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 10 }}>
        <button type="submit" disabled={loading || !stripe || repricing || !formReady} style={{
          width: "100%", padding: "18px", borderRadius: 999,
          background: loading ? "rgba(26,26,26,0.4)" : T.black,
          color: T.cream, border: "none", cursor: loading ? "not-allowed" : "pointer",
          fontFamily: "'Space Grotesk', system-ui, sans-serif", fontSize: 16, fontWeight: 700,
        }}>
          {loading ? "Holding your place…" : !formReady ? "Loading card form…" : repricing ? "Updating the price…" : "Hold my place"}
        </button>
        <button type="button" onClick={onClose} disabled={loading} style={{
          width: "100%", padding: "14px", borderRadius: 999,
          background: "transparent", color: "rgba(26,26,26,0.5)",
          border: "1.5px solid rgba(26,26,26,0.12)", cursor: "pointer",
          fontFamily: "'Space Grotesk', system-ui, sans-serif", fontSize: 14, fontWeight: 600,
        }}>
          Cancel
        </button>
      </div>

      <p style={{
        marginTop: 12, textAlign: "center",
        fontFamily: "'JetBrains Mono', monospace", fontSize: 10, fontWeight: 700,
        color: "rgba(26,26,26,0.35)", letterSpacing: "0.1em",
      }}>
        {popup
          ? (late ? "NO FREE CANCELLING FROM HERE" : `FREE TO CANCEL UP TO ${popup.freeCancelHours ?? 36} HRS BEFORE`)
          : late ? "ALREADY GOING AHEAD · NO FREE CANCELLING FROM HERE" : "FREE TO CANCEL UP TO 36 HOURS OUT"}
      </p>
      <p style={{ marginTop: 6, textAlign: "center", fontSize: 12, color: "rgba(26,26,26,0.5)", lineHeight: 1.45 }}>
        {mode === "setup"
          ? <>We save your card. Nothing is held or charged today.</>
          : <>We save your card. That&rsquo;s a hold, not a payment.</>}
      </p>
    </form>
  );
}

export default function HoldModal({
  sessionId,
  sessionTitle,
  accessToken,
  late = false,
  ao = false,
  popup = null,
  onClose,
}: {
  sessionId: string;
  sessionTitle: string;
  accessToken: string;
  /** Inside 36 hrs out: joining is still open but there's no free cancelling. */
  late?: boolean;
  /** Always going ahead (lib/alwaysOn.ts). */
  ao?: boolean;
  /** Pop-up · set price (lib/popup.ts). */
  popup?: Popup | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [quantity, setQuantity] = useState(1);
  const [step, setStep] = useState<"loading" | "card" | "error">("loading");
  const [amountCents, setAmountCents] = useState(0);
  // Changing the number of places re-prices without hiding the card form.
  const [repricing, setRepricing] = useState(false);
  const [mode, setMode] = useState<"setup" | "payment">("payment");
  const [attendeeId, setAttendeeId] = useState("");
  const [authUserId, setAuthUserId] = useState("");
  const [priceNZD, setPriceNZD] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");
  const [askName, setAskName] = useState(false);
  const [askPhone, setAskPhone] = useState(false);

  useEffect(() => {
    fetch("/api/holds", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${accessToken}`,
      },
      // Price only: nothing is created in Stripe until "Hold my place".
      body: JSON.stringify({ sessionId, quantity, prepare: true }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.error) {
          if (data.error === "Not logged in") {
            router.push(`/login?next=/sessions/${sessionId}`);
            return;
          }
          setErrorMsg(data.error);
          setStep("error");
          reportBookingError(accessToken, { sessionId, stage: "start", message: data.error, quantity });
          return;
        }
        setAmountCents(data.amountCents);
        setMode(data.mode === "setup" ? "setup" : "payment");
        setAttendeeId(data.attendeeId);
        setAuthUserId(data.authUserId);
        setPriceNZD(data.priceNZD);
        setAskName(!!data.profile?.needsName);
        setAskPhone(data.profile ? !data.profile.hasPhone : false);
        setStep("card");
        setRepricing(false);
      })
      .catch(() => {
        setErrorMsg("Could not connect. Please try again.");
        setStep("error");
        setRepricing(false);
      });
  }, [sessionId, accessToken, quantity]);

  return (
    <>
      <div onClick={onClose} style={{
        position: "fixed", inset: 0, background: "rgba(26,26,26,0.5)",
        zIndex: 40, backdropFilter: "blur(4px)", cursor: "pointer",
      }} />
      <div className="hold-modal-sheet" style={{
        position: "fixed", zIndex: 50,
        background: T.cream, overflowY: "auto",
      }}>
        <div style={{
          width: 40, height: 4, borderRadius: 2,
          background: "rgba(26,26,26,0.15)", margin: "0 auto 20px",
        }} />
        <h2 style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", color: T.black, marginBottom: 4 }}>
          Hold your place
        </h2>
        <p style={{ fontSize: 13, color: "rgba(26,26,26,0.55)", marginBottom: 16 }}>{sessionTitle}</p>

        {/* Quantity selector */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: T.black }}>Places</span>
          <div style={{ display: "flex", alignItems: "center", gap: 0, background: "rgba(26,26,26,0.06)", borderRadius: 999, padding: "4px" }}>
            {[1, 2, 3, 4, 5, 6].map(n => (
              <button
                key={n}
                type="button"
                onClick={() => { if (n !== quantity) { setQuantity(n); if (step === "card") setRepricing(true); else setStep("loading"); } }}
                style={{
                  width: 36, height: 36, borderRadius: 999, border: "none", cursor: "pointer",
                  fontFamily: "'JetBrains Mono', monospace", fontSize: 13, fontWeight: 700,
                  background: quantity === n ? T.black : "transparent",
                  color: quantity === n ? T.cream : "rgba(26,26,26,0.5)",
                  transition: "all .15s",
                }}
              >
                {n}
              </button>
            ))}
          </div>
          {quantity > 1 && <span style={{ fontSize: 12, color: "rgba(26,26,26,0.5)" }}>for you and your crew</span>}
        </div>

        {step === "loading" && (
          <div style={{ textAlign: "center", padding: "40px 0" }}>
            <div style={{
              width: 32, height: 32, borderRadius: "50%",
              border: "2.5px solid #14110F", borderTopColor: "transparent",
              animation: "spin 0.8s linear infinite", margin: "0 auto",
            }} />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          </div>
        )}

        {step === "error" && (
          <div style={{ textAlign: "center", padding: "20px 0" }}>
            <p style={{ color: T.red, fontSize: 14, marginBottom: 16 }}>{errorMsg}</p>
            <button onClick={onClose} style={{
              padding: "12px 24px", borderRadius: 999, background: T.black,
              color: T.cream, border: "none", cursor: "pointer",
              fontFamily: "'Space Grotesk', system-ui, sans-serif", fontSize: 14, fontWeight: 600,
            }}>Close</button>
          </div>
        )}

        {step === "card" && (
          // "Deferred" Elements: the card form is shown with today's amount,
          // and the Stripe payment itself is only created when they press
          // "Hold my place". These settings must match lib's PaymentIntent /
          // SetupIntent in app/api/holds/route.ts.
          <Elements
            key={mode}
            stripe={stripePromise}
            options={{
              ...(mode === "payment"
                ? { mode: "payment" as const, amount: amountCents, captureMethod: "manual" as const }
                : { mode: "setup" as const }),
              currency: "nzd",
              setupFutureUsage: "off_session",
              paymentMethodTypes: ["card"],
              appearance: {
                theme: "stripe",
                variables: {
                  colorPrimary: T.black,
                  colorBackground: "#FFFFFF",
                  colorText: T.black,
                  fontFamily: "'Space Grotesk', system-ui, sans-serif",
                  borderRadius: "12px",
                },
              },
            }}
          >
            <CardForm
              sessionId={sessionId}
              attendeeId={attendeeId}
              authUserId={authUserId}
              amountCents={amountCents}
              mode={mode}
              priceNZD={priceNZD}
              quantity={quantity}
              accessToken={accessToken}
              late={late}
              ao={ao}
              popup={popup}
              askName={askName}
              askPhone={askPhone}
              repricing={repricing}
              onClose={onClose}
            />
          </Elements>
        )}
      </div>
    </>
  );
}
