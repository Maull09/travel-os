"use client";

import { useRef, useState, type FormEvent } from "react";
import { queryString, value, type SearchParams } from "./marketplace";

const amenities = [["wifi", "Wi-Fi"], ["pool", "Pool"], ["breakfast", "Breakfast"], ["parking", "Parking"]];
const sortOptions = {
  flights: [["price", "Lowest price"], ["departure", "Departure time"], ["duration", "Shortest duration"]],
  hotels: [["price", "Lowest price"], ["name", "Property name"]],
};

export function SearchFilters({ mode, base, params, count }: {
  mode: "flights" | "hotels"; base: SearchParams; params: SearchParams; count: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const flight = mode === "flights";
  const sort = sortOptions[mode];
  const chosen = Array.isArray(params.amenity) ? params.amenity : [params.amenity];

  function apply(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const maxPrice = Number(data.get("max_price"));
    const from = Number(data.get("depart_after"));
    const to = Number(data.get("depart_before") || 24);
    const message = maxPrice > 0 && Number(data.get("min_price")) > maxPrice
      ? "Maximum price must be at least the minimum."
      : flight && from >= to ? "Latest departure must be after earliest departure." : "";
    setError(message);
    if (message) event.preventDefault();
  }

  return <>
    <button type="button" className="secondary-button" onClick={() => dialog.current?.showModal()}>
      Filters and sort{count > 0 && ` (${count})`}
    </button>
    <dialog className="filter-dialog" ref={dialog} aria-labelledby="filter-title">
      <div className="filter-dialog-heading">
        <h2 id="filter-title">Filters and sort</h2>
        <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>Close filters</button>
      </div>
      <form className="search-form filter-form" action={`/${mode}`} method="get" onSubmit={apply}>
        {Array.from(queryString(base)).map(([name, entry], index) =>
          <input key={index} type="hidden" name={name} value={entry} />)}
        <div className="search-fields">
          {flight ? <>
            <label>Stops<select name="stops" defaultValue={value(params, "stops")}>
              <option value="">Any</option><option value="0">Nonstop</option><option value="1">Up to 1 stop</option><option value="2">Up to 2 stops</option>
            </select></label>
            <label>Airline<input name="airline" maxLength={100} defaultValue={value(params, "airline")} /></label>
            <label>Earliest local departure hour<input name="depart_after" type="number" min={0} max={23} defaultValue={value(params, "depart_after")} /></label>
            <label>Latest local departure hour<input name="depart_before" type="number" min={1} max={24} defaultValue={value(params, "depart_before")} /></label>
          </> : <label>Room type<input name="room" maxLength={100} defaultValue={value(params, "room")} /></label>}
          <label>Minimum {flight ? "fare" : "nightly rate"} (IDR)<input name="min_price" type="number" min={0} max={1000000000} defaultValue={value(params, "min_price")} /></label>
          <label>Maximum {flight ? "fare" : "nightly rate"} (IDR)<input name="max_price" type="number" min={1} max={1000000000} defaultValue={value(params, "max_price")} /></label>
          <label>Sort by<select name="sort" defaultValue={value(params, "sort", "price")}>
            {sort.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
        </div>
        {!flight && <fieldset><legend>Property amenities</legend><div className="amenity-options">{amenities.map(([item, label]) => (
          <label key={item}><input type="checkbox" name="amenity" value={item} defaultChecked={chosen.includes(item)} />{label}</label>
        ))}</div></fieldset>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit">Apply filters</button>
      </form>
    </dialog>
  </>;
}
