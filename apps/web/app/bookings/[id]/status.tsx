"use client";

import { useEffect, useState } from "react";
import { displayDate, localTime, money } from "../../marketplace";
import { activeBooking, bookingPath, statusLabel, type Booking } from "../data";

export function BookingStatus({initial}:{initial:Booking}) {
  const [booking,setBooking] = useState(initial);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [refund,setRefund] = useState<{id:string;refundIDR:number;expiresAt:string;policyCutoffAt:string;
    lines:{itemId:string;name:string;terms:string;feeIDR:number;refundIDR:number}[]}>();
  const path = `/api/v1${bookingPath(initial.id)}`;
  const active = activeBooking(booking);
  const vouchersReady = booking.status==="confirmed" && booking.holdStatus==="sold" && booking.paymentStatus==="capture:succeeded";
  useEffect(()=>{
    if (!active) return;
    const controller = new AbortController();
    let timer: number;
    let remaining = 15;
    async function poll() {
      try {
        const response = await fetch(path,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(4000)])});
        if (!response.ok) throw Error("status");
        const latest:Booking = await response.json();
        setError("");
        setBooking(latest);
        if (!activeBooking(latest)) return;
      } catch {
        if (!controller.signal.aborted) setError("Booking status is temporarily unavailable.");
      }
      if (!controller.signal.aborted && --remaining > 0) timer = window.setTimeout(poll,2000);
    }
    timer = window.setTimeout(poll,2000);
    return ()=>{controller.abort();window.clearTimeout(timer);};
  },[active,path]);

  async function refresh() {
    setError("");setBusy(true);
    try {
      const response = await fetch(path,{signal:AbortSignal.timeout(4000)});
      if (!response.ok) throw Error("status");
      setBooking(await response.json());
    } catch {setError("Booking status is temporarily unavailable.");}
    finally {setBusy(false);}
  }

  async function cancel(confirmed: boolean) {
    setError("");
    setBusy(true);
    try {
      const response = await fetch(path+(confirmed ? "/cancellations" : "/cancellation-quote"), {
        method:"POST", headers:{"Content-Type":"application/json"}, signal:AbortSignal.timeout(6000),
        body:JSON.stringify(confirmed ? {quoteId:refund?.id,consent:true} : {}),
      });
      if (!response.ok) throw Error("cancellation");
      if (confirmed) {
        setBooking(await response.json());
        setRefund(undefined);
      } else setRefund(await response.json());
    } catch {
      setError(confirmed ? "Refresh to check the cancellation status, or retry this request." : "Refund details are unavailable. Refresh the booking to check eligibility.");
    } finally {setBusy(false);}
  }
  return <div className="checkout-layout">
    <div className="checkout-main">
      <section className="detail-panel"><h2>Itinerary</h2><ul className="checkout-line-list">{booking.lines.map(line=><li key={line.itemId}>
        <h3>{line.name}</h3><p>{displayDate(line.starts)}{line.starts!==line.ends&&` to ${displayDate(line.ends)}`}</p>
        {line.activity&&<p>{localTime(line.activity.meetingAt??line.activity.startsAt,line.activity.timezone)} · {line.activity.venue}</p>}
        <strong>{money.format(line.totalIDR)}</strong>
        {vouchersReady&&line.kind==="activity"&&<p><a className="market-button" href={`${path}/vouchers/${line.itemId}`}>Download activity voucher</a></p>}
      </li>)}</ul></section>
      <section className="detail-panel"><h2>Timeline</h2><ol>{booking.timeline.map((event,index)=><li key={index}>
        {statusLabel(event.status)} · <time dateTime={event.at}>{new Date(event.at).toLocaleString("en-GB",{timeZone:"Asia/Jakarta"})} WIB</time>
      </li>)}</ol></section>
    </div>
    <aside className="detail-panel checkout-total">
      <h2>Booking status</h2>
      <p role="status"><strong>{statusLabel(booking.status)}</strong></p>
      <p>Hold · {statusLabel(booking.holdStatus)}</p>
      {booking.holdStatus==="active" && <p>Hold until <time dateTime={booking.holdExpiresAt}>{new Date(booking.holdExpiresAt).toLocaleTimeString()}</time></p>}
      <p>Payment · {booking.paymentStatus ? statusLabel(booking.paymentStatus.replace(":"," ")) : "Pending"}</p>
      {booking.status==="cancel_pending" && <p>{booking.paymentStatus==="refund:unknown" ? "Checking the refund status." : "Refund pending."}</p>}
      <div className="checkout-amount"><span>Total</span><strong>{money.format(booking.totalIDR)}</strong></div>
      <button type="button" className="market-button secondary-button" disabled={busy} onClick={refresh}>{busy ? "Refreshing…" : "Refresh status"}</button>
      {vouchersReady &&
        <a className="market-button" href={`${path}/voucher`}>Download voucher</a>}
      {booking.cancellationEligible && !refund && <button className="market-button secondary-button" type="button" disabled={busy} onClick={()=>cancel(false)}>Review cancellation</button>}
      {booking.cancellationEligible && refund && <section aria-label="Cancellation review">
        <h3>Cancellation review</h3>
        <p>This cancels every item in the booking.</p>
        <ul>{refund.lines?.map(line=><li key={line.itemId}>
          <strong>{line.name}</strong><p>{line.terms}</p>
          <p>Fee {money.format(line.feeIDR)} · Refund {money.format(line.refundIDR)}</p>
        </li>)}</ul>
        <p>Refund {money.format(refund.refundIDR)} to your original payment method.</p>
        <p>Cancellation available until <time dateTime={refund.policyCutoffAt}>{new Date(refund.policyCutoffAt).toLocaleString()}</time></p>
        <p>Valid until <time dateTime={refund.expiresAt}>{new Date(refund.expiresAt).toLocaleTimeString()}</time></p>
        <button className="market-button" type="button" disabled={busy} onClick={()=>cancel(true)}>Confirm cancellation</button>
        <button className="market-button secondary-button" type="button" disabled={busy} onClick={()=>setRefund(undefined)}>Keep booking</button>
      </section>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </aside>
  </div>;
}
