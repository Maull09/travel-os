import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { identityRequest, safeWorkspace } from "../../identity";
import { catalogRequest, localTime, money, pickParams, searchHref, value, type Flight, type Hotel } from "../../marketplace";
import type { Selection,TripSummary } from "../../trips/data";
import { TripSelector } from "./trip-selector";

export const metadata = { title: "Offer details | TravelOS" };

type Overview = { kind: "airline" | "hotel"; name: string; location: string; variants: string[] };

export default async function Offer({ params, searchParams }: PageProps<"/offers/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const path = `/offers/${encodeURIComponent(id)}`;
  const [offer, account] = await Promise.all([
    catalogRequest<Overview>(`${path}/overview`), identityRequest("/account"),
  ]);
  if (!offer) notFound();
  if (account && !account.ok && account.status !== 401) throw Error("Account service unavailable");
  const isFlight = offer.kind === "airline";
  const returnPage = isFlight ? "/flights" : "/hotels";
  const suppliedBack = safeWorkspace(query.back);
  const back = suppliedBack.split("?")[0] === returnPage ? suppliedBack : returnPage;
  const cabin = value(query,"cabin",offer.variants[0]);
  const selection = isFlight ? { ...query, cabin } : query;
  const selectedRoom = value(query,"roomID");
  const offerURL = searchHref(path,selection);
  const [flight, rooms] = await Promise.all([
    isFlight ? catalogRequest<Flight>(searchHref(path,pickParams(selection,["cabin","adults"]))) : null,
    !isFlight && query.check_in && query.check_out
      ? catalogRequest<Hotel[]>(searchHref(path,pickParams(query,["check_in","check_out","guests","rooms"]))) : null,
  ]);
  const room = rooms?.find((item) => item.roomID === selectedRoom) ?? (selectedRoom ? undefined : rooms?.[0]);
  const hasDates = !!(query.check_in && query.check_out);
  const profile: {customer:boolean}|null = account?.ok ? await account.json() : null;
  const tripSelection: Selection|null = flight ? {offer:id,cabin:flight.cabin} : room ? {
    offer:id,room:room.roomID,checkIn:value(query,"check_in"),checkOut:value(query,"check_out"),rooms:Number(value(query,"rooms","1")),
  } : null;
  let trips:TripSummary[]=[];
  if (tripSelection && profile?.customer) {
    const result=await identityRequest("/trips");
    if(result?.status===401) throw Error("Account session changed");
    if(!result?.ok) throw Error("Trip service unavailable");
    trips=await result.json();
  }
  const travelerCount=Number(value(query,isFlight?"adults":"guests",isFlight?"1":"2"));

  return (
    <main className="marketplace results-page" id="main-content">
      <nav aria-label="Breadcrumb"><Link href={back}>Back to {isFlight ? "flight" : "hotel"} results</Link></nav>
      <h1>{offer.name}</h1>
      <p>{offer.location}</p>
      {!isFlight && offer.location === "DPS" && <figure className="offer-destination-photo">
        <Image src="/bali-lake-bratan.jpg" alt="Lake Bratan in Bali" width={500} height={330} />
        <figcaption>Destination photograph · Bali</figcaption>
      </figure>}
      <section className="offer-detail">
        {isFlight ? <>
          <h2>Flight and fare</h2>
          <nav className="results-actions" aria-label="Fare class">{offer.variants.map((variant) => (
            <Link key={variant} aria-current={variant === cabin ? "page" : undefined} href={searchHref(path,{...query,cabin:variant})}>{variant.replaceAll("_"," ")}</Link>
          ))}</nav>
          {flight && <>
            <ol className="itinerary-timeline">
              <li><strong>{flight.origin}</strong> · {localTime(flight.departure,flight.originZone)} ({flight.originZone})</li>
              <li><strong>{flight.destination}</strong> · {localTime(flight.arrival,flight.destinationZone)} ({flight.destinationZone})</li>
            </ol>
            <p>{flight.durationMinutes} minutes · {flight.stops ? `${flight.stops} stop(s)` : "Nonstop"}</p>
            <p><strong>{money.format(flight.priceIDR)}</strong> per adult · {money.format(flight.priceIDR * Number(value(query,"adults","1")))} estimated total</p>
            <p>{flight.terms}</p>
          </>}
        </> : <>
          <h2>Rooms for your stay</h2>
          {!hasDates && <form method="get" className="search-form" action={path}>
            <input type="hidden" name="back" value={back} />
            <div className="search-fields">
              <label>Check-in<input type="date" name="check_in" required /></label>
              <label>Check-out<input type="date" name="check_out" required /></label>
              <label>Guests<input type="number" name="guests" min={1} max={24} defaultValue={2} required /></label>
              <label>Rooms<input type="number" name="rooms" min={1} max={8} defaultValue={1} required /></label>
              <button>Check availability</button>
            </div>
          </form>}
          {!!rooms?.length && <ul className="offer-list">{rooms.map((item) => (
            <li className="offer-card" key={item.roomID}>
              <div><h3>{item.room}</h3><p>Up to {item.occupancy} guests per room</p><p>{item.terms}</p></div>
              <div className="offer-price">
                <strong>{money.format(item.nightlyIDR)}</strong><span>from, per room per night</span>
                <span>{money.format(item.totalIDR)} stay total</span>
                {room?.roomID === item.roomID ? <span>Selected</span> :
                  <Link href={searchHref(path,{...query,roomID:item.roomID})}>Select room</Link>}
              </div>
            </li>
          ))}</ul>}
        </>}
        {(flight || room) ? <p>Availability checked when this page loaded. Selection alone does not reserve inventory.</p> :
          (isFlight || hasDates) && <p role="status">This selection is unavailable. Try another fare, room, or dates.</p>}
        {!profile && <div className="results-actions">
          <Link href={`/login?${new URLSearchParams({returnTo:offerURL})}`}>Sign in to save this offer</Link>
        </div>}
        {profile?.customer&&tripSelection ?
          <TripSelector key={flight?.cabin??room?.roomID} selection={tripSelection} trips={trips}
            draft={value(query,"draft")} replacement={value(query,"replace")}
            travelers={Math.min(9,Math.max(1,travelerCount))} /> :
          <button disabled>Add to trip</button>}
      </section>
    </main>
  );
}
