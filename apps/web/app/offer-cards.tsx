import Link from "next/link";
import { cabinLabel, dayDifference, flightDuration, localDate, localTime, money, offerAnchor, propertyLocation, scheduleTime, searchHref, type Flight, type Hotel, type Property, type SearchParams } from "./marketplace";
import { airportPhotos, demoRoomPhoto, TravelImage } from "./travel-photos";
import { FacilityIcon, TravelIcon } from "./travel-icons";

export function Amenities({ items }: { items: string[] }) {
  if (!items.length) return null;
  return <ul className="amenity-tags" aria-label="Amenities">
    {items.map((item) => <li key={item}><FacilityIcon facility={item} />{item === "wifi" ? "Wi-Fi" : item}</li>)}
  </ul>;
}

export function FlightSchedule({ flight }: { flight: Flight }) {
  const departure = scheduleTime(flight.departure, flight.originZone);
  const arrival = scheduleTime(flight.arrival, flight.destinationZone);
  const arrivalOffset = dayDifference(localDate(flight.departure, flight.originZone), localDate(flight.arrival, flight.destinationZone));
  return <div className="flight-schedule">
    <div>
      <strong>{departure.clock}</strong>
      <span>{flight.origin} · {departure.day}</span>
    </div>
    <div className="flight-duration">
      <span>{flightDuration(flight.durationMinutes)}</span>
      <span>{flight.stops ? `${flight.stops} ${flight.stops === 1 ? "stop" : "stops"}` : "Nonstop"}</span>
    </div>
    <div>
      <strong>{arrival.clock}</strong>
      <span>{flight.destination} · {arrival.day}</span>
      {arrivalOffset > 0 && <span className="arrival-offset">{arrivalOffset === 1 ? "Next day" : `+${arrivalOffset} days`}</span>}
    </div>
  </div>;
}

export function FlightCard({ flight, back, params, select, preview = false }: {
  flight: Flight; back: string; params?: SearchParams; select?: { href: string; label: string }; preview?: boolean;
}) {
  const detail = searchHref(`/offers/${flight.id}`, { ...params, cabin: flight.cabin, back });
  const photo = airportPhotos[flight.destination];
  const adults = Number(params?.adults ?? 1);
  return <li className={`offer-card flight-card${photo ? " flight-card-with-photo" : ""}`} id={offerAnchor(flight.id)}>
    {photo && <figure className="offer-card-photo flight-card-photo">
      <TravelImage photo={photo} decorative sizes={preview ? "(max-width: 767px) 95vw, 32vw" : "(max-width: 767px) 95vw, 176px"} />
      <figcaption>{photo.label}</figcaption>
    </figure>}
    <div className="offer-card-copy">
      <h3>{flight.originCity} to {flight.destinationCity}</h3>
      <p>{flight.airline} · {flight.number}</p>
      <p className="cabin-label">{cabinLabel(flight.cabin)}</p>
    </div>
    <FlightSchedule flight={flight} />
    <div className="offer-price">
      <strong>{money.format(flight.priceIDR)}</strong>
      <span>per adult</span>
      {adults > 1 && flight.partyTotalIDR !== undefined && <span>{money.format(flight.partyTotalIDR)} for {adults} adults</span>}
      <div className="offer-card-actions">
        <Link className={select ? "quiet-link" : "market-button secondary-button"} href={detail}
          aria-label={`View flight ${flight.number}, ${flight.origin} to ${flight.destination}, ${localTime(flight.departure, flight.originZone)}`}>View flight</Link>
        {select && <Link className="market-button" href={select.href}>{select.label}</Link>}
      </div>
    </div>
  </li>;
}

export function HotelCard({ property, city, back, params, rate, preview = false }: {
  property: Property; city?: string; back: string; params?: SearchParams; rate?: Hotel; preview?: boolean;
}) {
  const detail = searchHref(`/offers/${property.id}`, { ...params, back });
  const reviews = property.sampleReviews;
  const nightly = rate?.nightlyIDR ?? property.startingNightlyIDR;
  return <li className="offer-card hotel-card" id={offerAnchor(property.id)}>
    <figure className="offer-card-photo hotel-card-photo">
      <TravelImage photo={demoRoomPhoto(property.id)} decorative sizes={preview ? "(max-width: 767px) 95vw, 32vw" : "(max-width: 767px) 95vw, 245px"} />
    </figure>
    <div className="offer-card-copy">
      <h3>{property.name}</h3>
      <p className="fact-line"><TravelIcon name="pin" />{propertyLocation(city ?? property.destination, property.address)}</p>
      {reviews && <Link href={`${detail}#reviews`} className="hotel-card-reviews">
        <span><TravelIcon name="star" /><strong>{reviews.average.toFixed(1)}</strong><span> / 5</span></span>
        {reviews.count} {reviews.count === 1 ? "review" : "reviews"}
      </Link>}
      <Amenities items={property.amenities.slice(0, 4)} />
    </div>
    <div className="hotel-card-footer">
      <div className="offer-price">
        {nightly !== undefined ? <>
          <strong><small>From</small> {money.format(nightly)}</strong>
          <span>per room per night</span>
          {rate && <span>{money.format(rate.totalIDR)} stay total</span>}
        </> : <span>Choose dates for room rates</span>}
      </div>
      <div className="offer-card-actions">
        <Link className={rate ? "quiet-link" : "market-button secondary-button"} href={detail}
          aria-label={`View hotel ${property.name}`}>View hotel</Link>
        {rate && <Link className="market-button" href={`${detail}#rooms`}>View rooms</Link>}
      </div>
    </div>
  </li>;
}
