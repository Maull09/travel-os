import type { Metadata } from "next";
import Link from "next/link";
import { FlightCard } from "../offer-cards";
import { CatalogPageOptions, CatalogPagination } from "../catalog-pagination";
import { SearchForm } from "../search-form";
import { ResultControls } from "../search-results";
import { PhotoCredits } from "../travel-photos";
import { browsePage, cabinLabel, catalogRequest, displayDate, flightFields, localDate, money, pickParams, resultPage, searchHref, value, type Destination, type Flight, type SearchParams } from "../marketplace";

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
  const api = returning && outbound
    ? { ...params, origin: destination, destination: origin, departure_date: returnDate, depart_at_or_after: outbound.arrival }
    : { ...params, depart_at_or_after: undefined };
  const page = searched && !invalid && !(outbound && (!round || inbound))
    ? await resultPage<Flight>("/flights",api)
    : null;
  const catalog = searched ? null : await browsePage<Flight>("flights", params);
  const back = searchHref("/flights", params);
  const base = pickParams(params, returning ? [...flightFields, "outbound", "outbound_price"] : flightFields);
  const place = (code: string) => destinations.find((item) => item.code === code)?.city ?? code;
  const adults = value(params, "adults", "1");
  const searchLabel = searched && !invalid ? `${place(origin)} to ${place(destination)}` : "Search by route and dates";
  const searchDates = round && returnDate ? `${displayDate(departure)} to ${displayDate(returnDate)}` : displayDate(departure);

  return (
    <main id="main-content" className="marketplace results-page">
      <div className="market-heading">
        <h1>Find flights</h1>
        <p>Browse upcoming departures or search for a specific route and date.</p>
      </div>
      <details key={back} className="search-editor" open={invalid || undefined}>
        <summary><span><strong>{searchLabel}</strong>{searched && !invalid &&
          <small>{searchDates} · {adults} {adults === "1" ? "adult" : "adults"} · {cabinLabel(value(params, "cabin", "economy"))}</small>
        }</span><span className="search-edit-action">{searched ? "Edit search" : "Search flights"}</span></summary>
        <SearchForm mode="flights" destinations={destinations} params={params} now={now} preserveFilters />
      </details>
      {stale && <p role="alert" className="form-error">The selected fare changed or is no longer available. Choose a current result.</p>}
      {outbound && <section className="selection-summary" aria-label="Flight selection">
        <h2>{returning && !inbound ? "Outbound selected" : "Flight selection"}</h2>
        <p>{outbound.airline} {outbound.number} · {outbound.origin} to {outbound.destination} · {money.format(outbound.priceIDR)} per adult</p>
        {inbound && <p>{inbound.airline} {inbound.number} · {inbound.origin} to {inbound.destination} · {money.format(inbound.priceIDR)} per adult</p>}
        <Link href={searchHref("/flights",{...params,outbound:undefined,outbound_price:undefined,inbound:undefined,inbound_price:undefined,cursor:undefined})}>Change outbound selection</Link>
      </section>}
      {!searched && <section className="catalog-section" id="catalog" aria-labelledby="flight-catalog-title">
        <div className="catalog-heading"><h2 id="flight-catalog-title">Upcoming flights</h2></div>
        {!catalog
          ? <p className="catalog-empty">This catalog page is unavailable. <Link href="/flights">Return to the first page</Link>.</p>
          : <>
            <CatalogPageOptions path="/flights" params={params} page={catalog} />
            {!catalog.total && catalog.offset === 0 && <p className="catalog-empty">No upcoming flights are listed right now.</p>}
            <ul className="offer-list">{catalog.items.map((flight) =>
              <FlightCard key={flight.id} flight={flight} params={pickParams(params, ["draft", "replace"])} back={back} />)}
            </ul>
            <CatalogPagination path="/flights" params={params} page={catalog} />
          </>}
      </section>}
      {searched && (invalid || (!page && !(outbound && (!round || inbound)))) &&
        <p role="alert" className="form-error">Check the airports, dates and filters, then search again.</p>}
      {searched && !invalid && !(outbound && (!round || inbound)) && <ResultControls mode="flights" params={params} base={{ ...base, limit: params.limit }} back={back} />}
      {outbound && (!round || inbound) && <Link className="quiet-link" href={`/login?${new URLSearchParams({ returnTo: back })}`}>Sign in and return to results</Link>}
      {page && <section className="catalog-section" id="catalog" aria-labelledby="flight-results-title">
        <div className="catalog-heading"><h2 id="flight-results-title">{returning ? "Choose your return flight" : "Available outbound flights"}</h2></div>
        <CatalogPageOptions path="/flights" params={params} page={page} />
        {!page.total && page.offset === 0 && <p className="catalog-empty">No flights match these filters. Edit your dates or clear the applied filters.</p>}
        <ul className="offer-list">{page.items.map((flight) => {
          const href = returning
            ? searchHref("/flights",{...params,inbound:flight.id,inbound_price:String(flight.priceIDR),cursor:undefined})
            : searchHref("/flights",{...params,outbound:flight.id,outbound_price:String(flight.priceIDR),inbound:undefined,inbound_price:undefined,cursor:undefined});
          return <FlightCard key={flight.id} flight={flight} back={back}
            params={pickParams(params, ["adults", "draft", "replace"])}
            select={{ href, label: returning ? "Select return" : "Select outbound" }} />;
        })}</ul>
        <CatalogPagination path="/flights" params={params} page={page} />
      </section>}
      <PhotoCredits />
    </main>
  );
}
