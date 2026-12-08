import type { Metadata } from "next";
import Link from "next/link";
import { SearchForm } from "../search-form";
import { catalogRequest, hotelFields, localDate, money, pickParams, resultPage, searchHref, value, type Destination, type Hotel } from "../marketplace";

export const metadata: Metadata = { title: "Hotels | TravelOS" };

export default async function Hotels({ searchParams }: PageProps<"/hotels">) {
  const params = await searchParams;
  const now = new Date().toISOString();
  const destinations = (await catalogRequest<Destination[]>("/destinations")) ?? [];
  const destination = value(params,"destination").toUpperCase();
  const checkIn = value(params,"check_in");
  const checkOut = value(params,"check_out");
  const searched = !!(destination || checkIn || checkOut);
  const zone = destinations.find(({ code }) => code === destination)?.timezone ?? "Asia/Jakarta";
  const invalid = searched && (!destination || checkIn < localDate(now,zone) || checkOut <= checkIn);
  const page = searched && !invalid ? await resultPage<Hotel>("/hotels",params) : null;
  const property = value(params,"property");
  const roomOptions = property && page?.items.some((item) => item.id === property)
    ? await catalogRequest<Hotel[]>(searchHref(`/offers/${encodeURIComponent(property)}`,pickParams(params,hotelFields)))
    : null;
  const properties = new Map<string,Hotel>();
  for (const hotel of page?.items ?? []) {
    const previous = properties.get(hotel.id);
    if (!previous || hotel.nightlyIDR < previous.nightlyIDR) properties.set(hotel.id,hotel);
  }

  return (
    <main id="main-content" className="marketplace results-page">
      <h1>Find hotels</h1>
      <SearchForm key={searchHref("/hotels",params)} mode="hotels" destinations={destinations} params={params} now={now} filters />
      {searched && <div className="results-actions">
        <Link href={searchHref("/hotels",pickParams(params,hotelFields))}>Clear filters</Link>
        <Link href={`/login?${new URLSearchParams({returnTo:searchHref("/hotels",params)})}`}>Sign in and return to results</Link>
      </div>}
      {!searched && <p>Choose a destination, stay dates, and room count to find simulated stays.</p>}
      {searched && !page && <p role="alert" className="form-error">Check the destination, dates, occupancy and filters, then search again.</p>}
      {page && <section aria-label="Hotel results">
        <h2>Available stays</h2>
        {!page.items.length && <p>No rooms match your full stay. Try changing the dates, filters or number of rooms.</p>}
        <ul className="offer-list">{[...properties.values()].map((hotel) => (
          <li key={hotel.id} className="offer-card" id={`hotel-${hotel.id}`}>
            <div><h3>{hotel.name}</h3><p>{hotel.address}</p><p>{hotel.amenities.join(" · ")}</p></div>
            <div className="offer-price">
              <strong>{money.format(hotel.nightlyIDR)}</strong><span>from, per room per night</span>
              <span>{money.format(hotel.totalIDR)} total for this stay</span>
              {property === hotel.id
                ? <Link href={searchHref("/hotels",{...params,property:undefined})+`#hotel-${hotel.id}`}>Hide rooms</Link>
                : <Link className="market-button" href={searchHref("/hotels",{...params,property:hotel.id})+`#hotel-${hotel.id}`}>View rooms</Link>}
            </div>
            {property === hotel.id && <div className="room-options">
              <h4>Rooms for your dates</h4>
              {roomOptions?.length ? <ul>{roomOptions.map((room) => <li key={room.roomID}>
                <strong>{room.room}</strong> · Up to {room.occupancy} guests per room
                <p>{money.format(room.nightlyIDR)} per room per night · {money.format(room.totalIDR)} stay total</p>
                <p>{room.terms}</p>
                <Link href={searchHref(`/offers/${room.id}`,{...pickParams(params,hotelFields),roomID:room.roomID,back:searchHref("/hotels",params)})}>Open room offer</Link>
              </li>)}</ul> : <p role="status">These rooms are no longer available for the dates and occupancy selected.</p>}
            </div>}
          </li>
        ))}</ul>
        {page.nextCursor !== null && <Link className="market-button secondary-button" href={searchHref("/hotels",{...params,property:undefined,cursor:String(page.nextCursor)})}>Load more</Link>}
      </section>}
    </main>
  );
}
