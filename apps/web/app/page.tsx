import Link from "next/link";
import { FlightCard, HotelCard } from "./offer-cards";
import { SearchForm } from "./search-form";
import { browsePage, catalogRequest, searchHref, value, type Destination, type Flight, type Property } from "./marketplace";
import { baliCliffs, destinationPhotos, PhotoCredits, TravelImage } from "./travel-photos";

export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const mode = value(params, "tab") === "hotels" ? "hotels" : "flights";
  const destination = value(params, "destination");
  const stayDestination = value(params, "stay_destination").toUpperCase();
  const [destinations, flights, stays] = await Promise.allSettled([
    catalogRequest<Destination[]>("/destinations"),
    browsePage<Flight>("flights"),
    browsePage<Property & { city: string }>("hotels", { destination: stayDestination }),
  ]);
  const places = destinations.status === "fulfilled" ? destinations.value ?? [] : [];
  const suggestions = places.filter((place) => place[mode]);
  const hotelDestinations = [{ code: "", city: "All destinations" }, ...places.filter((place) => place.hotels)];
  const departures = flights.status === "fulfilled" ? flights.value?.items ?? [] : [];
  const seenDestinations = new Set<string>();
  const upcomingFlights = departures.filter(({ destination }) => {
    if (seenDestinations.has(destination)) return false;
    seenDestinations.add(destination);
    return true;
  }).slice(0, 3);
  const suggestedStays = stays.status === "fulfilled" ? stays.value?.items.slice(0, 3) ?? [] : [];
  const homeContext = { tab: value(params, "tab"), destination, stay_destination: stayDestination };
  const back = searchHref("/", homeContext);
  return (
    <main id="main-content" className="marketplace home-market">
      <section className="travel-hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <h1 id="home-title">Explore Indonesia</h1>
          <p>Find your next flight or place to stay.</p>
        </div>
        <figure>
          <TravelImage photo={baliCliffs} sizes="(max-width: 767px) 95vw, (max-width: 1280px) 58vw, 720px" preload />
          <figcaption>{baliCliffs.label}</figcaption>
        </figure>
      </section>
      <section className="home-search" id="home-search" aria-label="Search travel">
        <nav className="search-tabs" aria-label="Travel type">
          <Link href={searchHref("/", { ...homeContext, tab: "flights" })} scroll={false} aria-current={mode === "flights" ? "page" : undefined}>Flights</Link>
          <Link href={searchHref("/", { ...homeContext, tab: "hotels" })} scroll={false} aria-current={mode === "hotels" ? "page" : undefined}>Hotels</Link>
        </nav>
        <SearchForm key={`${mode}:${destination}`} mode={mode} destinations={places} params={{destination}} now={new Date().toISOString()} />
      </section>
      <section className="catalog-section" aria-labelledby="home-flights">
        <div className="catalog-heading">
          <h2 id="home-flights">Upcoming flights</h2>
          <Link className="quiet-link" href="/flights">View all flights</Link>
        </div>
        {upcomingFlights.length ? <ul className="offer-list home-flight-list">
          {upcomingFlights.map((flight) => <FlightCard key={flight.id} flight={flight} back={back} preview />)}
        </ul> : <p className="catalog-empty">{flights.status === "rejected"
          ? "Flight previews are temporarily unavailable. Open Flights to try again."
          : "No upcoming flights are listed right now."}</p>}
      </section>
      <section className="catalog-section home-hotel-section" aria-labelledby="home-hotels">
        <div className="catalog-heading">
          <h2 id="home-hotels">Explore hotels</h2>
          <Link className="quiet-link" href={searchHref("/hotels", { destination: stayDestination })}>View all hotels</Link>
        </div>
        {hotelDestinations.length > 1 && <nav className="hotel-destinations" aria-label="Explore hotels by destination">
          {hotelDestinations.map(({ code, city }) => (
            <Link key={code} href={`${searchHref("/", { ...homeContext, stay_destination: code })}#home-hotels`}
              aria-current={stayDestination === code ? "page" : undefined} prefetch={false}>{city}</Link>
          ))}
        </nav>}
        {suggestedStays.length ? <ul className="offer-list home-hotel-list">
          {suggestedStays.map((property) => <HotelCard key={property.id} property={property} city={property.city} back={back} preview />)}
        </ul> : <p className="catalog-empty">{stays.status === "rejected"
          ? "Hotel previews are temporarily unavailable. Open Hotels to try again."
          : "No hotels are listed right now."}</p>}
      </section>
      {suggestions.length > 0 && <section className="destinations">
        <h2>Explore destinations</h2>
        <ul>{suggestions.map((place) => {
          const photo = destinationPhotos[place.code];
          return <li key={place.code}>
            <Link href={`${searchHref("/", { ...homeContext, tab: mode, destination: place.code })}#home-search`}>
              {photo && <span className="destination-tile-photo">
                <TravelImage photo={photo} sizes="(max-width: 767px) 45vw, 300px" decorative />
              </span>}
              <span className="destination-tile-name">{place.city} <small>{place.code}</small></span>
            </Link>
          </li>;
        })}</ul>
      </section>}
      <footer className="customer-footer">
        <Link href="/login">Sign in</Link>
      </footer>
      <PhotoCredits />
    </main>
  );
}
