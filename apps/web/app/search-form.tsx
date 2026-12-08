"use client";

import { useState, type FormEvent } from "react";
import { localDate, value, type Destination, type SearchParams } from "./marketplace";

const cabinOptions = [
  ["economy","Economy"], ["premium_economy","Premium economy"], ["business","Business"], ["first","First"],
];
const amenities = ["wifi", "pool", "breakfast", "parking"];

export function SearchForm({ mode, destinations, params, filters = false, now }: {
  mode: "flights" | "hotels"; destinations: Destination[]; params: SearchParams; now: string; filters?: boolean;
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
    const minPrice = Number(form.get("min_price"));
    const maxPrice = Number(form.get("max_price"));
    let message = "";
    if (flight && origin.toUpperCase() === destination.toUpperCase()) message = "Choose different departure and arrival airports.";
    else if (start < today) message = "Choose a date from today onward.";
    else if (flight && roundTrip && end < start) message = "The return date must be on or after departure.";
    else if (!flight && end <= start) message = "Check-out must be after check-in.";
    else if (!flight && Number(form.get("rooms")) > Number(form.get("guests"))) message = "Choose at least one guest per room.";
    else if (maxPrice > 0 && minPrice > maxPrice) message = "Maximum price must be at least the minimum.";
    if (message) event.preventDefault();
    setError(message);
  }

  const chosenAmenities = Array.isArray(params.amenity) ? params.amenity : [params.amenity];
  return (
    <form className="search-form" action={`/${mode}`} method="get" onSubmit={validate}>
      {["draft","replace"].map((field)=>value(params,field)&&<input key={field} type="hidden" name={field} value={value(params,field)} />)}
      {flight && (
        <label className="trip-kind">Trip type
          <select name="trip" value={roundTrip ? "round" : "oneway"} onChange={(e) => setRoundTrip(e.target.value === "round")}>
            <option value="oneway">One way</option><option value="round">Round trip</option>
          </select>
        </label>
      )}
      <div className="search-fields">
        {flight && <label>From <input name="origin" autoComplete="off" list="marketplace-destinations" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="CGK" pattern="[A-Za-z]{3}" maxLength={3} required /></label>}
        {flight && <button type="button" className="secondary-button swap" onClick={() => { setOrigin(destination); setDestination(origin); }}>Swap airports</button>}
        <label>{flight ? "To" : "Destination"}
          <input name="destination" autoComplete="off" list="marketplace-destinations" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="DPS" pattern="[A-Za-z]{3}" maxLength={3} required />
        </label>
        <datalist id="marketplace-destinations">{destinations.map((place) => <option key={place.code} value={place.code}>{place.city}</option>)}</datalist>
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
      {filters && (
        <details className="search-filters" open={Boolean(params.min_price || params.max_price || params.stops || params.airline || params.amenity || params.room || params.depart_after || params.depart_before || params.sort)}>
          <summary>Filters and sort</summary>
          <div className="search-fields">
            {flight ? (
              <>
                <label>Stops<select name="stops" defaultValue={value(params,"stops")}>
                  <option value="">Any</option><option value="0">Nonstop</option><option value="1">Up to 1 stop</option><option value="2">Up to 2 stops</option>
                </select></label>
                <label>Airline<input name="airline" maxLength={100} defaultValue={value(params,"airline")} /></label>
                <label>Earliest departure hour<input name="depart_after" type="number" min={0} max={23} defaultValue={value(params,"depart_after")} /></label>
                <label>Latest departure hour<input name="depart_before" type="number" min={1} max={24} defaultValue={value(params,"depart_before")} /></label>
              </>
            ) : <label>Room type<input name="room" maxLength={100} defaultValue={value(params,"room")} /></label>}
            <label>Minimum {flight ? "fare" : "nightly rate"} (IDR)<input name="min_price" type="number" min={0} max={1000000000} defaultValue={value(params,"min_price")} /></label>
            <label>Maximum {flight ? "fare" : "nightly rate"} (IDR)<input name="max_price" type="number" min={1} max={1000000000} defaultValue={value(params,"max_price")} /></label>
            <label>Sort by<select name="sort" defaultValue={value(params,"sort","price")}>
              <option value="price">Lowest price</option>
              {flight ? <><option value="departure">Departure time</option><option value="duration">Shortest duration</option></> : <option value="name">Property name</option>}
            </select></label>
          </div>
          {!flight && <fieldset><legend>Amenities</legend><div className="amenity-options">{amenities.map((item) => (
            <label key={item}><input type="checkbox" name="amenity" value={item} defaultChecked={chosenAmenities.includes(item)} />{item}</label>
          ))}</div></fieldset>}
          <button type="submit" className="secondary-button">Apply filters</button>
        </details>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}
