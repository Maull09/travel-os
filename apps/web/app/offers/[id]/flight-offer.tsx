import Link from "next/link";
import { cabinLabel, flightDuration, money, searchHref, value, type Flight, type ReviewSample, type SearchParams } from "../../marketplace";
import { TravelIcon } from "../../travel-icons";
import { AirportGuide } from "./airport-guide";
import { OfferFAQ, ReviewSection } from "./offer-guide";

function RouteEnd({ kind, city, code, instant, zone }: {
  kind: "Departure" | "Arrival"; city: string; code: string; instant: string; zone: string;
}) {
  const timeZone = zone;
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" });
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
  const date = new Date(instant);
  return <div className="itinerary-end">
    <span>{kind}</span>
    <strong>{code}</strong>
    <a className="quiet-link" href={`#airport-${kind.toLowerCase()}`}>{city} airport</a>
    <time dateTime={instant}><strong>{clock.format(date)}</strong><span>{day.format(date)}</span></time>
  </div>;
}

export function FlightOffer({ fares, cabin, path, query, reviews }: {
  fares: Flight[]; cabin: string; path: string; query: SearchParams; reviews: ReviewSample[];
}) {
  const schedule = fares[0];
  const chosen = fares.find((fare) => fare.cabin === cabin && fare.partyTotalIDR);
  const adults = Number(value(query, "adults", "1"));
  if (!schedule) return <p className="catalog-empty" role="status">This departure is no longer available. Return to flights to choose another date.</p>;
  const stops = schedule.stops ? `${schedule.stops} ${schedule.stops === 1 ? "stop" : "stops"}` : "Nonstop";
  return <>
    <section className="detail-panel flight-itinerary" aria-labelledby="itinerary">
      <h2 id="itinerary">Flight itinerary</h2>
      <div className="itinerary-route">
        <RouteEnd kind="Departure" city={schedule.originCity} code={schedule.origin} instant={schedule.departure} zone={schedule.originZone} />
        <div className="itinerary-connection">
          <span>{flightDuration(schedule.durationMinutes)}</span><span className="itinerary-line" aria-hidden="true" /><span>{stops}</span>
        </div>
        <RouteEnd kind="Arrival" city={schedule.destinationCity} code={schedule.destination} instant={schedule.arrival} zone={schedule.destinationZone} />
      </div>
      <p className="detail-note">Times are local to each airport.</p>
    </section>
    <section className="detail-panel fare-panel" aria-labelledby="fare-options">
      <h2 id="fare-options">Choose your cabin</h2>
      <ul className="fare-list">
        {fares.map((fare) => {
          const active = fare.cabin === cabin && Boolean(fare.partyTotalIDR);
          return <li key={fare.cabin} className={active ? "selected-fare" : undefined}>
            <div><h3>{cabinLabel(fare.cabin)}</h3>
              {fare.partyTotalIDR ? <p>{money.format(fare.priceIDR)} per adult</p> : <p>Unavailable for this party</p>}
              {fare.partyTotalIDR && adults > 1 ? <p>{money.format(fare.partyTotalIDR)} for {adults} adults</p> : null}
            </div>
            {active ? <strong className="selected-room">Selected cabin</strong> : fare.partyTotalIDR &&
              <Link className="market-button secondary-button" scroll={false}
                href={searchHref(path, { ...query, cabin: fare.cabin })}>Select {cabinLabel(fare.cabin)}</Link>}
          </li>;
        })}
      </ul>
      {chosen ? <>
        {(chosen.carryOnKG !== undefined || chosen.checkedBagKG !== undefined) && <>
          <h3>Baggage allowance</h3>
          <dl className="room-facts">
            {chosen.carryOnKG !== undefined && <div><dt className="fact-line"><TravelIcon name="luggage" />Cabin baggage</dt><dd>{chosen.carryOnKG} kg per adult</dd></div>}
            {chosen.checkedBagKG !== undefined && <div><dt className="fact-line"><TravelIcon name="luggage" />Checked baggage</dt><dd>{chosen.checkedBagKG} kg per adult</dd></div>}
          </dl>
        </>}
        {chosen.terms && <><h3>Fare conditions</h3><p>{chosen.terms}</p></>}
      </> : <p role="status">Choose an available cabin or return to flights and edit your search.</p>}
    </section>
    <AirportGuide flight={schedule} />
    <ReviewSection reviews={reviews} />
    <OfferFAQ items={[
      { question: "Which time zone is shown?", answer: "The itinerary shows departure and arrival times in each airport's local time." },
      { question: "Where can I see my baggage allowance?", answer: "Choose a cabin to see the published carry-on and checked baggage allowance per adult." },
      { question: "Where can I find change or cancellation rules?", answer: "Check the fare conditions for your selected cabin. When conditions are available, they appear below the cabin options." },
    ]} />
  </>;
}
