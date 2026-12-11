import { cabinLabel, flightDuration, money, searchHref, value, type Flight, type ReviewSample, type SearchParams } from "../../marketplace";
import { TravelIcon } from "../../travel-icons";
import { AirportGuide } from "./airport-guide";
import { OfferFAQ, ReviewSection } from "./offer-guide";
import { RateChoiceCard, RateConditions, RateHighlights } from "./rate-details";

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

export function FlightOffer({ fares, selectedCabin, rateOption, path, query }: {
  fares: Flight[]; selectedCabin?: string; rateOption: string; path: string; query: SearchParams;
}) {
  const schedule = fares[0];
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
      <h2 id="fare-options">Cabins and fares</h2>
      <ul className="fare-list">
        {fares.map((fare) => {
          const label = cabinLabel(fare.cabin);
          const choices = [{
            id: "", name: "Standard", unitIDR: fare.priceIDR, totalIDR: fare.partyTotalIDR,
            checkedBagKG: fare.checkedBagKG, terms: fare.terms, inclusions: fare.inclusions,
          }, ...(fare.rateOptions ?? [])];
          return <li key={fare.cabin} className="cabin-group">
            <h3>{label}</h3>
            <ul className="rate-choice-grid" aria-label={`${label} fares`}>
              {choices.map((choice) => <RateChoiceCard key={choice.id} name={choice.name} context={label}
                selected={fare.cabin === selectedCabin && choice.id === rateOption}
                href={choice.totalIDR ? searchHref(path, { ...query, cabin: fare.cabin, rate_option: choice.id }) : undefined}
                conditions={choice.terms && <RateConditions label="Fare conditions"><p>{choice.terms}</p></RateConditions>}
                price={choice.totalIDR ? <>
                  <strong>{money.format(choice.unitIDR)}</strong><span>per adult</span>
                  {adults > 1 && <span>{money.format(choice.totalIDR)} for {adults} adults</span>}
                </> : <span>Unavailable for this party</span>}>
                {(fare.carryOnKG !== undefined || choice.checkedBagKG !== undefined) && <ul className="rate-highlights" aria-label="Baggage allowance per adult">
                  {fare.carryOnKG !== undefined && <li className="fact-line"><TravelIcon name="luggage" />{fare.carryOnKG} kg cabin baggage</li>}
                  {choice.checkedBagKG !== undefined && <li className="fact-line"><TravelIcon name="luggage" />{choice.checkedBagKG} kg checked baggage</li>}
                </ul>}
                <RateHighlights product="flight" inclusions={choice.inclusions} />
              </RateChoiceCard>)}
            </ul>
          </li>;
        })}
      </ul>
      {!selectedCabin && <p role="status">Choose an available fare or return to flights and edit your search.</p>}
    </section>
  </>;
}

export function FlightGuide({ schedule, reviews }: { schedule: Flight; reviews: ReviewSample[] }) {
  return <>
    <AirportGuide flight={schedule} />
    <ReviewSection reviews={reviews} />
    <OfferFAQ items={[
      { question: "Which time zone is shown?", answer: "The itinerary shows departure and arrival times in each airport's local time." },
      { question: "Where can I see my baggage allowance?", answer: "Each fare lists the cabin and checked baggage allowances per adult." },
      { question: "Where can I find change or cancellation rules?", answer: "Open Fare conditions on your fare to review deadlines and fees." },
    ]} />
  </>;
}
