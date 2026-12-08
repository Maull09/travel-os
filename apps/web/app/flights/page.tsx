import type { Metadata } from "next";
import Link from "next/link";
import { SearchForm } from "../search-form";
import { catalogRequest, flightFields, localDate, localTime, money, pickParams, resultPage, searchHref, value, type Destination, type Flight, type SearchParams } from "../marketplace";

export const metadata: Metadata = { title: "Flights | TravelOS" };

function belongs(flight: Flight, origin: string, destination: string, day: string, price: string) {
  return flight.origin === origin && flight.destination === destination &&
    localDate(flight.departure, flight.originZone) === day && flight.priceIDR.toString() === price;
}

async function selection(id: string, params: SearchParams) {
  if (!id) return null;
  return catalogRequest<Flight>(searchHref(`/offers/${encodeURIComponent(id)}`, pickParams(params, ["cabin","adults"])));
}

export default async function Flights({ searchParams }: PageProps<"/flights">) {
  const params = await searchParams;
  const now = new Date().toISOString();
  const destinations = (await catalogRequest<Destination[]>("/destinations")) ?? [];
  const origin = value(params,"origin").toUpperCase();
  const destination = value(params,"destination").toUpperCase();
  const departure = value(params,"departure_date");
  const returnDate = value(params,"return_date");
  const round = value(params,"trip") === "round";
  const searched = !!(origin || destination || departure);
  const zone = destinations.find(({ code }) => code === origin)?.timezone ?? "Asia/Jakarta";
  const invalid = searched && (!origin || !destination || origin === destination || departure < localDate(now,zone) ||
    (round && (!returnDate || returnDate < departure)));
  const outboundID = value(params,"outbound");
  const inboundID = value(params,"inbound");
  let outbound: Flight | null = null;
  let inbound: Flight | null = null;
  let stale = false;
  if (!invalid && searched && outboundID) {
    const selected = await selection(outboundID, params);
    if (selected && belongs(selected,origin,destination,departure,value(params,"outbound_price"))) outbound = selected;
    else stale = true;
  }
  if (round && outbound && inboundID) {
    const selected = await selection(inboundID, params);
    if (selected && belongs(selected,destination,origin,returnDate,value(params,"inbound_price")) &&
      Date.parse(selected.departure) >= Date.parse(outbound.arrival)) inbound = selected;
    else stale = true;
  }
  const returning = !!(round && outbound);
  const api = returning
    ? { ...params, origin: destination, destination: origin, departure_date: returnDate }
    : params;
  const page = searched && !invalid && !(outbound && (!round || inbound))
    ? await resultPage<Flight>("/flights",api)
    : null;
  const clear = searchHref("/flights",pickParams(params,flightFields));
  const results = page?.items.filter((item) => !returning || !outbound || Date.parse(item.departure) >= Date.parse(outbound.arrival)) ?? [];

  return (
    <main id="main-content" className="marketplace results-page">
      <h1>Find flights</h1>
      <SearchForm key={searchHref("/flights",params)} mode="flights" destinations={destinations} params={params} now={now} filters />
      {searched && <div className="results-actions">
        <Link href={clear}>Clear filters</Link>
        <Link href={`/login?${new URLSearchParams({returnTo: searchHref("/flights",params)})}`}>Sign in and return to results</Link>
      </div>}
      {stale && <p role="alert" className="form-error">The selected fare changed or is no longer available. Choose a current result.</p>}
      {outbound && <section className="selection-summary" aria-label="Flight selection">
        <h2>{returning && !inbound ? "Outbound selected" : "Flight selection"}</h2>
        <p>{outbound.airline} {outbound.number} · {outbound.origin} to {outbound.destination} · {money.format(outbound.priceIDR)} per adult</p>
        {inbound && <p>{inbound.airline} {inbound.number} · {inbound.origin} to {inbound.destination} · {money.format(inbound.priceIDR)} per adult</p>}
        <p>Selected for this search. No reservation has been made.</p>
        <Link href={searchHref("/flights",{...params,outbound:undefined,outbound_price:undefined,inbound:undefined,inbound_price:undefined,cursor:undefined})}>Change outbound selection</Link>
      </section>}
      {!searched && <p>Enter a route and travel dates to see available simulated flights.</p>}
      {searched && (invalid || (!page && !(outbound && (!round || inbound)))) &&
        <p role="alert" className="form-error">Check the airports, dates and filters, then search again.</p>}
      {page && <section aria-label={returning ? "Return flights" : "Outbound flights"}>
        <h2>{returning ? "Choose your return flight" : "Available outbound flights"}</h2>
        {!results.length && <p>No matching flights here. Try another date or clear the filters.</p>}
        <ul className="offer-list">{results.map((flight) => {
          const href = returning
            ? searchHref("/flights",{...params,inbound:flight.id,inbound_price:String(flight.priceIDR),cursor:undefined})
            : searchHref("/flights",{...params,outbound:flight.id,outbound_price:String(flight.priceIDR),inbound:undefined,inbound_price:undefined,cursor:undefined});
          return <li key={flight.id} className="offer-card">
            <div>
              <h3>{flight.airline} <small>{flight.number}</small></h3>
              <p>{localTime(flight.departure,flight.originZone)} {flight.origin} → {localTime(flight.arrival,flight.destinationZone)} {flight.destination}</p>
              <p>{Math.floor(flight.durationMinutes/60)}h {flight.durationMinutes%60}m · {flight.stops ? `${flight.stops} stop${flight.stops === 1 ? "" : "s"}` : "Nonstop"} · {flight.cabin.replaceAll("_"," ")}</p>
              <details><summary>View details</summary><p>Times are local. Departs in {flight.originZone} and arrives in {flight.destinationZone}. Simulated fare.</p>
                <Link href={searchHref(`/offers/${flight.id}`,{...pickParams(params,["cabin","adults","draft","replace"]),back:searchHref("/flights",params)})}>Open flight offer</Link>
              </details>
            </div>
            <div className="offer-price">
              <strong>{money.format(flight.priceIDR)}</strong><span>per adult</span>
              <Link className="market-button" href={href}>{returning ? "Select return" : "Select outbound"}</Link>
            </div>
          </li>;
        })}</ul>
        {page.nextCursor !== null && <Link className="market-button secondary-button" href={searchHref("/flights",{...params,cursor:String(page.nextCursor)})}>Load more</Link>}
      </section>}
    </main>
  );
}
