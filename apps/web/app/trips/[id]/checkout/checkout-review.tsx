"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { displayDate, localTime, money } from "../../../marketplace";
import { mutate, MutationError, mutationError } from "../../../mutation";

type QuoteLine = {
  itemId: string; kind: "airline" | "hotel" | "activity"; name: string; starts: string; ends: string;
  quantity: number; unit: "seat" | "room" | "participant"; totalIDR: number; terms: string;
  nights?: { date: string; terms: string }[];
  activity?: { startsAt:string; endsAt:string; meetingAt?:string; timezone:string; adults:number; children:number; adultIDR:number; childIDR?:number; venue:string };
};
type Quote = { id: string; digest: string; expiresAt: string; totalIDR: number; lines: QuoteLine[] };

function checkoutError(error: unknown) {
  if (error instanceof MutationError) {
    switch (error.code) {
      case "quote_expired": return "This quote expired. Refresh it to review the latest total.";
      case "quote_changed": return "The price or terms changed. Refresh the quote to review the update.";
      case "trip_conflict": return "This trip changed. Return to the trip and open checkout again.";
      case "incompatible_itinerary": return "The dates or flight connections conflict. Edit the trip to continue.";
      case "invalid_travelers": return "Enter a name for each traveler and a fictional example.test email address.";
      case "approval_exists": return "This quote was already approved.";
    }
  }
  return mutationError(error, "Check the traveler details and try again.");
}

function QuoteItems({ lines }: { lines: QuoteLine[] }) {
  const groups = [["airline", "Flights"], ["hotel", "Hotels"], ["activity", "Activities"]];
  return <section className="detail-panel checkout-lines" aria-labelledby="checkout-lines-title">
    <h2 id="checkout-lines-title">Itinerary and terms</h2>
    {groups.filter(([kind]) => lines.some(line => line.kind === kind)).map(([kind, name]) => <section key={kind}>
    <h3>{name}</h3><ul className="checkout-line-list">
      {lines.filter(line => line.kind === kind).map((line) => {
        const termsVary = line.nights?.some((night) => night.terms !== line.nights?.[0].terms);
        return <li key={line.itemId}>
          <div className="checkout-line-heading">
            <div>
              <h4>{line.name}</h4>
              <p className="detail-note">
                {displayDate(line.starts)}{line.starts !== line.ends && ` to ${displayDate(line.ends)}`}
                {" · "}{line.quantity} {line.unit}{line.quantity !== 1 && "s"}
              </p>
              {line.activity && <p className="detail-note">
                {localTime(line.activity.meetingAt ?? line.activity.startsAt, line.activity.timezone)} · {line.activity.venue}
                <br />{line.activity.adults} adult · {money.format(line.activity.adultIDR)} each
                {line.activity.children > 0 && line.activity.childIDR !== undefined &&
                  ` · ${line.activity.children} child · ${money.format(line.activity.childIDR)} each`}
              </p>}
            </div>
            <strong>{money.format(line.totalIDR)}</strong>
          </div>
          {termsVary ? <dl className="checkout-night-terms">
            {line.nights?.map(({ date, terms }) => <div key={date}><dt>{displayDate(date)}</dt><dd>{terms}</dd></div>)}
          </dl> : line.terms && <p className="checkout-line-terms">{line.terms}</p>}
        </li>;
      })}
    </ul></section>)}
  </section>;
}

export function CheckoutReview({ tripId, revision, partySize }: { tripId: string; revision: number; partySize: number }) {
  const [quote, setQuote] = useState<Quote>();
  const [now, setNow] = useState(0);
  const [pending, setPending] = useState<"quote" | "approval" | null>(null);
  const [consent, setConsent] = useState(false);
  const [approval, setApproval] = useState<string>();
  const [checking, setChecking] = useState(false);
  const submitting = useRef(false);
  const router = useRouter();
  const operationSlot = `travelos-booking-${tripId}`;
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!quote) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [quote]);

  const seconds = quote ? Math.max(0, Math.ceil((Date.parse(quote.expiresAt) - now) / 1000)) : 0;
  const countdown = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  function invalidate() {
    setQuote(undefined);
    setConsent(false);
    setApproval(undefined);
    setMessage("");
  }

  async function requestQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const travelers = Array.from({ length: partySize }, (_, index) => ({
      firstName: fields.get(`first-${index}`),
      lastName: fields.get(`last-${index}`),
    }));
    invalidate();
    setPending("quote");
    try {
      const result = await mutate<Quote>(`/trips/${tripId}/quotes`, "POST", { revision, travelers, contactEmail: fields.get("contact") });
      setNow(Date.now());
      setQuote(result);
    } catch (error) {
      setMessage(checkoutError(error));
    } finally {
      setPending(null);
    }
  }

  async function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote || !consent || Date.now() >= Date.parse(quote.expiresAt) || submitting.current) return;
    submitting.current = true;
    setMessage("");
    setPending("approval");
    const key = `checkout-${quote.id}`;
    try {
      const approved = approval ?? (await mutate<{ id: string }>(`/quotes/${quote.id}/approvals`, "POST", { digest: quote.digest, consent })).id;
      setApproval(approved);
      sessionStorage.setItem(operationSlot, key);
      try {
        const response = await fetch("/api/v1/bookings", {
          method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key },
          body: JSON.stringify({ quote_id: quote.id, approval_id: approved }),
          signal: AbortSignal.timeout(6500),
        });
        if (!response.ok) {
          const result = await response.json();
          throw new MutationError(response.status, result.code);
        }
        const booked: { id: string } = await response.json();
        sessionStorage.removeItem(operationSlot);
        router.replace(`/bookings/${booked.id}`);
      } catch (error) {
        if (error instanceof MutationError && error.status < 500) {
          sessionStorage.removeItem(operationSlot);
          throw error;
        }
        await lookupBooking();
      }
    } catch (error) {
      setMessage(checkoutError(error));
    } finally {
      setPending(null);
      submitting.current = false;
    }
  }

  async function lookupBooking() {
    const key = sessionStorage.getItem(operationSlot);
    if (!key) {
      setMessage("There is no previous checkout request for this trip.");
      return;
    }
    setChecking(true);
    try {
      const response = await fetch("/api/v1/bookings/operation", { headers: { "Idempotency-Key": key }, signal: AbortSignal.timeout(4000) });
      if (response.ok) {
        const result: { id: string } = await response.json();
        sessionStorage.removeItem(operationSlot);
        router.replace(`/bookings/${result.id}`);
        return;
      }
      setMessage("Booking status is still unavailable. Check the same request again.");
    } catch {
      setMessage("Booking status is still unavailable. Check the same request again.");
    } finally {
      setChecking(false);
    }
  }

  return <div className="checkout-layout">
    <div className="checkout-main">
      <section className="detail-panel" aria-labelledby="checkout-travelers-title">
        <h2 id="checkout-travelers-title">Traveler details</h2>
        <p className="detail-note">Use fictional names and an example.test email address.</p>
        <form id="checkout-travelers" className="search-form checkout-travelers" onSubmit={requestQuote} onChange={invalidate}>
          <fieldset disabled={Boolean(pending)}>
            {Array.from({ length: partySize }, (_, index) => <fieldset className="checkout-person" key={index}>
              <legend>Traveler {index + 1}</legend>
              <div className="search-fields">
                <label>First name<input name={`first-${index}`} maxLength={70} autoComplete="off" required /></label>
                <label>Last name<input name={`last-${index}`} maxLength={70} autoComplete="off" required /></label>
              </div>
            </fieldset>)}
            <label className="checkout-contact">Contact email
              <input name="contact" type="email" placeholder="traveler@example.test" maxLength={254} autoComplete="off" required />
            </label>
            <button className="market-button">{pending === "quote" ? "Getting quote…" : quote ? "Refresh quote" : "Get quote"}</button>
          </fieldset>
        </form>
      </section>
      {quote && <QuoteItems lines={quote.lines} />}
    </div>
    <aside className="detail-panel checkout-total" aria-labelledby="checkout-total-title">
      <h2 id="checkout-total-title">Quote summary</h2>
      {quote ? <>
        <div className="checkout-amount"><span>Total</span><strong>{money.format(quote.totalIDR)}</strong></div>
        {seconds > 0 ? <p className="detail-note">Expires in <time role="timer" aria-live="off">{countdown}</time></p> :
          <p className="form-error" role="status">This quote expired. Refresh it to review the latest total.</p>}
          <form onSubmit={approve} className="checkout-approval">
            <label><input type="checkbox" checked={consent} disabled={!seconds || Boolean(pending)} onChange={event => setConsent(event.target.checked)} />
              I approve the displayed total and terms.</label>
            <button className="market-button" disabled={!seconds || !consent || Boolean(pending)}>
              {pending === "approval" ? "Submitting…" : "Approve and book"}
            </button>
          </form>
        {seconds === 0 && <button className="market-button secondary-button" form="checkout-travelers" disabled={Boolean(pending)}>Refresh quote</button>}
      </> : <p className="detail-note">Enter traveler details to see current prices and terms.</p>}
      {message && <p role="alert" className="form-error">{message}</p>}
      <button type="button" className="market-button secondary-button" onClick={lookupBooking} disabled={checking || Boolean(pending)}>
        {checking ? "Checking booking status…" : "Check previous booking request"}
      </button>
    </aside>
  </div>;
}
