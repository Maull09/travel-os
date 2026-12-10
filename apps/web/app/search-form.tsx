"use client";

import { useState, type FormEvent } from "react";
import { flightFilters, hotelFilters, localDate, pickParams, queryString, value, type Destination, type SearchParams } from "./marketplace";

const cabinOptions = [
  ["economy","Economy"], ["premium_economy","Premium economy"], ["business","Business"], ["first","First"],
];
export function SearchForm({ mode, destinations, params, now, preserveFilters = false }: {
  mode: "flights" | "hotels"; destinations: Destination[]; params: SearchParams; now: string; preserveFilters?: boolean;
}) {
  const flight = mode === "flights";
  const [roundTrip, setRoundTrip] = useState(value(params,"trip") === "round");
  const [origin, setOrigin] = useState(value(params,"origin"));
  const [destination, setDestination] = useState(value(params,"destination"));
  const [start, setStart] = useState(value(params,flight ? "departure_date" : "check_in"));
  const [error, setError] = useState("");
  const departingFrom = (flight ? origin : destination).toUpperCase();
  const zone = destinations.find(({ code }) => code === departingFrom)?.timezone ?? "Asia/Jakarta";
  const today = localDate(now, zone);
  const startTime = Date.parse(start);
  const minimumHotelOut = Number.isFinite(startTime)
    ? new Date(startTime + 86_400_000).toISOString().slice(0,10)
    : today;

  function validate(event: FormEvent<HTMLFormElement>) {
    const form = new FormData(event.currentTarget);
    const end = String(form.get(flight ? "return_date" : "check_out") ?? "");
    let message = "";
    if (flight && origin.toUpperCase() === destination.toUpperCase()) message = "Choose different departure and arrival airports.";
    else if (start < today) message = "Choose a date from today onward.";
    else if (flight && roundTrip && end < start) message = "The return date must be on or after departure.";
    else if (!flight && end <= start) message = "Check-out must be after check-in.";
    else if (!flight && Number(form.get("rooms")) > Number(form.get("guests"))) message = "Choose at least one guest per room.";
    if (message) event.preventDefault();
    setError(message);
  }

  const passthrough = ["draft", "replace", ...(preserveFilters ? ["limit", ...(flight ? flightFilters : hotelFilters)] : [])];
  return (
    <form className="search-form" action={`/${mode}`} method="get" onSubmit={validate}>
      {Array.from(queryString(pickParams(params, passthrough))).map(([name, entry], index) =>
        <input key={index} type="hidden" name={name} value={entry} />)}
      <div className="search-fields">
        {flight && (
          <label className="trip-kind">Trip type
            <select name="trip" value={roundTrip ? "round" : "oneway"} onChange={(e) => setRoundTrip(e.target.value === "round")}>
              <option value="oneway">One way</option><option value="round">Round trip</option>
            </select>
          </label>
        )}
        <div className={flight ? "route-fields" : "destination-field"}>
          {flight && <label>From <input name="origin" autoComplete="off" list="marketplace-destinations" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="CGK" pattern="[A-Za-z]{3}" maxLength={3} required /></label>}
          {flight && <button type="button" className="secondary-button swap" aria-label="Swap airports" onClick={() => { setOrigin(destination); setDestination(origin); }}>Swap</button>}
          <label>{flight ? "To" : "Destination"}
            <input name="destination" autoComplete="off" list="marketplace-destinations" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="DPS" pattern="[A-Za-z]{3}" maxLength={3} required />
          </label>
          <datalist id="marketplace-destinations">{destinations.filter((place) => flight || place.hotels).map((place) => <option key={place.code} value={place.code}>{place.city}</option>)}</datalist>
        </div>
        <label>{flight ? "Departure" : "Check-in"}
          <input name={flight ? "departure_date" : "check_in"} type="date" min={today} value={start} onChange={(e) => setStart(e.target.value)} required />
        </label>
        {(!flight || roundTrip) && (
          <label>{flight ? "Return" : "Check-out"}
            <input name={flight ? "return_date" : "check_out"} type="date" min={flight ? (start || today) : minimumHotelOut} defaultValue={value(params,flight ? "return_date" : "check_out")} required />
          </label>
        )}
        {flight ? (
          <>
            <label>Adults<input name="adults" type="number" min={1} max={9} defaultValue={value(params,"adults","1")} required /></label>
            <label>Cabin<select name="cabin" defaultValue={value(params,"cabin","economy")}>{cabinOptions.map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          </>
        ) : (
          <>
            <label>Guests<input name="guests" type="number" min={1} max={24} defaultValue={value(params,"guests","2")} required /></label>
            <label>Rooms<input name="rooms" type="number" min={1} max={8} defaultValue={value(params,"rooms","1")} required /></label>
          </>
        )}
        <button type="submit">Search {mode}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}
