import Link from "next/link";
import { useState } from "react";
import { localTime, money } from "../marketplace";
import type { Flight, Preferences, Proposal } from "./types";
import styles from "./planner.module.css";

const stayDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function FlightRow({ title, flight }: { title: string; flight: Flight }) {
  return <div>
    <dt>{title}</dt>
    <dd><strong>{flight.origin} → {flight.destination}</strong></dd>
    <dd>{localTime(flight.departure, flight.originZone)} – {localTime(flight.arrival, flight.destinationZone)} local</dd>
    <dd>{flight.airline} {flight.number} · {flight.stops ? `${flight.stops} stop${flight.stops > 1 ? "s" : ""}` : "Nonstop"}</dd>
    <dd>{money.format(flight.partyTotalIDR)}</dd>
  </div>;
}

export function Proposals({ items, preferences, applying, apply }: {
  items: Proposal[];
  preferences: Preferences;
  applying: boolean;
  apply: (proposal: Proposal) => void;
}) {
  const [transferReviewed,setTransferReviewed]=useState(false);
  const includesActivity=items.some(item=>item.activity);
  return <section aria-labelledby="proposal-title" className={styles.proposals}>
    <div className={styles.sectionHeader}>
      <h2 id="proposal-title">{items.length > 1 ? "Compare itineraries" : "Your itinerary"}</h2>
      <a href="#trip-preferences">Edit preferences</a>
    </div>
    {includesActivity&&<label className={styles.transferReview}><input type="checkbox" checked={transferReviewed}
      onChange={event=>setTransferReviewed(event.target.checked)} /> I’ve reviewed travel time from the hotel to the activity venue.</label>}
    <div className={styles.options}>
      {items.map(option => <article key={`${option.outbound.id}/${option.inbound.id}/${option.stay.roomID}/${option.activity?.slot}/${option.activity?.package}`} className={styles.option}>
        <header><h3>{option.reason}</h3><strong>{money.format(option.total)}</strong>
          <p>Total for {preferences.adults} {preferences.adults === 1 ? "traveler" : "travelers"} · {preferences.rooms} {preferences.rooms === 1 ? "room" : "rooms"}</p>
        </header>
        <dl>
          <FlightRow title="Outbound flight" flight={option.outbound} />
          <div>
            <dt>Stay</dt>
            <dd><strong><Link target="_blank" rel="noreferrer"
              aria-label={`${option.stay.name} (opens in a new tab)`}
              href={`/offers/${option.stay.id}?check_in=${preferences.departure}&check_out=${preferences.return_date}&guests=${preferences.adults}&rooms=${preferences.rooms}`}
            >{option.stay.name}</Link></strong></dd>
            <dd>{option.stay.room}</dd>
            <dd>{stayDate.formatRange(new Date(preferences.departure), new Date(preferences.return_date))}</dd>
            {option.stay.checkInTime && option.stay.checkOutTime && <dd>
              Check-in from {option.stay.checkInTime.slice(0, 5)} · Check-out by {option.stay.checkOutTime.slice(0, 5)}
            </dd>}
            <dd>{money.format(option.stay.totalIDR)}</dd>
          </div>
          {option.activity&&<div>
            <dt>Activity</dt>
            <dd><strong>{option.activity.name}</strong> · {option.activity.packageName}</dd>
            <dd>{localTime(option.activity.meetingAt??option.activity.startsAt,option.activity.timezone)}</dd>
            <dd>{option.activity.venue}</dd>
            <dd>{money.format(option.activity.totalIDR)}</dd>
          </div>}
          <FlightRow title="Return flight" flight={option.inbound} />
        </dl>
        <button type="button" onClick={() => apply(option)} disabled={applying||includesActivity&&!transferReviewed}>Apply to draft</button>
      </article>)}
    </div>
  </section>;
}
