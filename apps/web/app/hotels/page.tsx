import type { Metadata } from "next";
import Link from "next/link";
import { HotelCard } from "../offer-cards";
import { CatalogPageOptions, CatalogPagination } from "../catalog-pagination";
import { SearchForm } from "../search-form";
import { ResultControls } from "../search-results";
import { PhotoCredits } from "../travel-photos";
import { browsePage, catalogRequest, dayDifference, displayDate, hotelFields, localDate, pickParams, resultPage, searchHref, value, type Destination, type Hotel, type Property } from "../marketplace";

export const metadata: Metadata = { title: "Hotels | TravelOS" };

export default async function Hotels({ searchParams }: PageProps<"/hotels">) {
  const params = await searchParams;
  const now = new Date().toISOString();
  const destination = value(params, "destination").toUpperCase();
  const checkIn = value(params, "check_in");
  const checkOut = value(params, "check_out");
  const searched = !!(checkIn || checkOut);
  const [knownDestinations, catalog] = await Promise.all([
    catalogRequest<Destination[]>("/destinations"),
    searched ? null : browsePage<Property & { city: string }>("hotels", params),
  ]);
  const destinations = knownDestinations ?? [];
  const place = destinations.find(({ code }) => code === destination);
  const nights = dayDifference(checkIn, checkOut);
  const invalid = !destination || checkIn < localDate(now, place?.timezone ?? "Asia/Jakarta") || !(nights > 0 && nights <= 30);
  const page = searched && !invalid ? await resultPage<Hotel>("/hotels", { ...params, group: "property" }) : null;
  const detailParams = pickParams(params, hotelFields);
  const back = searchHref("/hotels", params);
  const guests = value(params, "guests", "2");
  const rooms = value(params, "rooms", "1");
  return (
    <main id="main-content" className="marketplace results-page">
      <div className="market-heading">
        <h1>Find hotels</h1>
        <p>Explore places to stay, then choose your dates for room rates and availability.</p>
      </div>
      <details key={back} className="search-editor" open={(searched && invalid) || undefined}>
        <summary><span><strong>{place ? place.city : "Search by destination and dates"}</strong>
          {searched && !invalid && <small>{displayDate(checkIn)} to {displayDate(checkOut)} · {nights} {nights === 1 ? "night" : "nights"}
            {" · "}{guests} {guests === "1" ? "guest" : "guests"} · {rooms} {rooms === "1" ? "room" : "rooms"}</small>}
        </span><span className="search-edit-action">{searched ? "Edit search" : "Search hotels"}</span></summary>
        <SearchForm mode="hotels" destinations={destinations} params={params} now={now} preserveFilters />
      </details>
      {!searched && <section className="catalog-section" id="catalog" aria-labelledby="hotel-catalog-title">
        <div className="catalog-heading"><h2 id="hotel-catalog-title">{place ? `Explore hotels in ${place.city}` : "Explore hotels"}</h2>
          {destination && <Link className="quiet-link" href={searchHref("/hotels", { ...params, destination: undefined, cursor: undefined })}>All destinations</Link>}
        </div>
        {!catalog
          ? <p className="catalog-empty">This catalog page is unavailable. <Link href="/hotels">Return to the first page</Link>.</p>
          : <>
            <CatalogPageOptions path="/hotels" params={params} page={catalog} />
            {!catalog.total && catalog.offset === 0 && <p className="catalog-empty">No hotels are listed right now.</p>}
            <ul className="offer-list">{catalog.items.map((property) =>
              <HotelCard key={property.id} property={property} city={property.city} back={back} params={detailParams} />)}
            </ul>
            <CatalogPagination path="/hotels" params={params} page={catalog} />
          </>}
      </section>}
      {searched && !page && <p role="alert" className="form-error">Check the destination, dates, occupancy and filters, then search again.</p>}
      {searched && !invalid && <ResultControls mode="hotels" params={params} base={{ ...detailParams, limit: params.limit }} back={back} />}
      {page && <section className="catalog-section" id="catalog" aria-labelledby="hotel-results-title">
        <div className="catalog-heading"><h2 id="hotel-results-title">Available stays</h2></div>
        <CatalogPageOptions path="/hotels" params={params} page={page} />
        {!page.total && page.offset === 0 && <p className="catalog-empty">No rooms match your stay. Edit the dates, change the number of rooms or clear the filters.</p>}
        <ul className="offer-list">{page.items.map((hotel) =>
          <HotelCard key={hotel.id} property={hotel} city={place?.city} rate={hotel} back={back} params={detailParams} />)}
        </ul>
        <CatalogPagination path="/hotels" params={params} page={page} />
      </section>}
      <PhotoCredits />
    </main>
  );
}
