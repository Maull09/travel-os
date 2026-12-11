import Link from "next/link";
import { notFound } from "next/navigation";
import { identityRequest, safeWorkspace } from "../../identity";
import { cabinLabel, catalogRequest, displayDate, hotelRateName, localDate, localTime, money, offerAnchor, pickParams, propertyLocation, searchHref, stayFields, value, type Flight, type Hotel, type OfferOverview } from "../../marketplace";
import { hotelReferencePhotos, PhotoCredits, propertyDestinationPhoto, roomGallery } from "../../travel-photos";
import type { Selection, TripSummary } from "../../trips/data";
import { TripSelector } from "./trip-selector";
import { HotelRooms, StayForm } from "./hotel-rooms";
import { FlightGuide, FlightOffer } from "./flight-offer";
import { OfferGallery } from "./offer-gallery";
import { HotelGuide } from "./hotel-guide";
import { OfferSummary, type SummaryDetails } from "./offer-summary";

export const metadata = { title: "Offer details | TravelOS" };

export default async function Offer({ params, searchParams }: PageProps<"/offers/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const path = `/offers/${encodeURIComponent(id)}`;
  const [offer, account] = await Promise.all([
    catalogRequest<OfferOverview>(`${path}/overview`), identityRequest("/account"),
  ]);
  if (!offer) notFound();
  if (account && !account.ok && account.status !== 401) throw Error("Account service unavailable");

  const isFlight = offer.kind === "airline";
  const returnPage = isFlight ? "/flights" : "/hotels";
  const suppliedBack = safeWorkspace(query.back);
  const backPath = suppliedBack.split("?")[0];
  const fromListing = backPath === returnPage || backPath === "/";
  const back = fromListing ? `${suppliedBack}#${offerAnchor(id)}` : returnPage;
  const cabin = value(query, "cabin", offer.variants[0]);
  const selection = isFlight ? { ...query, cabin } : query;
  const selectedRoom = value(query, "roomID");
  const rateOption = value(query, "rate_option");
  const offerURL = searchHref(path, selection);
  const hasDates = !!(value(query, "check_in") && value(query, "check_out"));
  const [fares, rooms] = await Promise.all([
    isFlight ? catalogRequest<Flight[]>(searchHref(`${path}/fares`, pickParams(query, ["adults"]))) : null,
    !isFlight && hasDates
      ? catalogRequest<Hotel[]>(searchHref(path, pickParams(query, stayFields))) : null,
  ]);
  const schedule = fares?.[0];
  const flight = fares?.find((fare) => fare.cabin === cabin && fare.partyTotalIDR &&
    (!rateOption || fare.rateOptions?.some((option) => option.id === rateOption && option.totalIDR)));
  const room = selectedRoom ? rooms?.find((item) => item.roomID === selectedRoom &&
    (!rateOption || item.rateOptions?.some((option) => option.id === rateOption))) : rateOption ? undefined : rooms?.[0];
  const option = (flight ?? room)?.rateOptions?.find((item) => item.id === rateOption);
  const partyTotal = option?.totalIDR ?? flight?.partyTotalIDR;
  const profile: { customer: boolean } | null = account?.ok ? await account.json() : null;
  const travelerCount = Number(value(query, isFlight ? "adults" : "guests", isFlight ? "1" : "2"));
  const checkIn = value(query, "check_in");
  const checkOut = value(query, "check_out");
  const roomCount = Number(value(query, "rooms", "1"));
  const tripSelection: Selection | null = flight ? { offer: id, cabin: flight.cabin, rateOption: option?.id } : room ? {
    offer: id, room: room.roomID, checkIn, checkOut, rooms: roomCount,
    rateOption: option?.id,
  } : null;
  let summaryDetails: SummaryDetails | undefined;
  if (flight && partyTotal) {
    summaryDetails = {
      name: `${cabinLabel(flight.cabin)} · ${option?.name ?? "Standard"}`,
      facts: [
        ["Route", `${flight.origin} to ${flight.destination}`],
        ["Departure", <time key="departure" dateTime={flight.departure}>{localTime(flight.departure, flight.originZone)}</time>],
        ["Travelers", `${travelerCount} ${travelerCount === 1 ? "adult" : "adults"}`],
      ],
      total: partyTotal,
    };
    if (travelerCount > 1) summaryDetails.facts.push(["Fare per adult", money.format(option?.unitIDR ?? flight.priceIDR)]);
  } else if (room) {
    summaryDetails = {
      name: `${room.room} · ${option?.name ?? hotelRateName(room.nightlyRates)}`,
      facts: [
        ["Check-in", <time key="check-in" dateTime={checkIn}>{displayDate(checkIn)}</time>],
        ["Check-out", <time key="check-out" dateTime={checkOut}>{displayDate(checkOut)}</time>],
        ["Rooms and guests", `${roomCount} ${roomCount === 1 ? "room" : "rooms"} · ${travelerCount} ${travelerCount === 1 ? "guest" : "guests"}`],
      ],
      total: option?.totalIDR ?? room.totalIDR,
    };
  }
  let trips: TripSummary[] = [];
  if (tripSelection && profile?.customer && travelerCount <= 9) {
    const result = await identityRequest("/trips");
    if (result?.status === 401) throw Error("Account session changed");
    if (!result?.ok) throw Error("Trip service unavailable");
    trips = await result.json();
  }
  const today = localDate(new Date().toISOString(), offer.timezone ?? "Asia/Jakarta");
  const canSave = !!tripSelection && travelerCount <= 9;
  const hotelDestination = isFlight ? undefined : propertyDestinationPhoto(offer.location);
  const location = propertyLocation(offer.city ?? offer.location, offer.address);
  const hasRules = offer.checkInTime || offer.checkOutTime || offer.houseRules.length > 0;
  const firstRoomPhoto = roomGallery(offer.rooms.find((room) => room.demoGallery)?.demoGallery)[0];
  const propertyPhotos = firstRoomPhoto ? hotelReferencePhotos(offer.location, offer.amenities) : [];
  const photoItems = [...propertyPhotos, firstRoomPhoto, hotelDestination]
    .flatMap((photo) => photo ? [{ photo, caption: photo.label }] : []);

  return (
    <main className="marketplace results-page offer-detail" id="main-content">
      <nav className="offer-back" aria-label="Breadcrumb">
        <Link className="quiet-link" href={back}>{backPath === "/" ? "Back to home" : isFlight ? "Back to flights" : "Back to hotels"}</Link>
      </nav>
      <header className="market-heading offer-detail-heading">
        <h1>{isFlight ? schedule ? `${schedule.originCity} to ${schedule.destinationCity}` : offer.location : offer.name}</h1>
        <p>{isFlight ? offer.name : location}</p>
        {!isFlight && offer.description && <p className="offer-intro">{offer.description}</p>}
      </header>
      {isFlight ? schedule && <nav className="offer-sections" aria-label="Flight detail sections">
        <a href="#itinerary">Itinerary</a><a href="#fare-options">Cabins and fares</a>
        <a href="#airports">Airports</a><a href="#reviews">Reviews</a><a href="#faq">FAQ</a>
      </nav> : <nav className="offer-sections" aria-label="Hotel detail sections">
        {photoItems.length > 0 && <a href="#photos">Photos</a>}<a href="#rooms">Rooms</a>
        {offer.amenities.length > 0 && <a href="#property-facilities">Facilities</a>}
        <a href="#location">Location</a>{hasRules && <a href="#house-rules">House rules</a>}
        <a href="#reviews">Reviews</a><a href="#faq">FAQ</a>
      </nav>}
      <div className="offer-detail-layout">
        <div className="offer-detail-main">
          {isFlight ? <FlightOffer fares={fares ?? []} selectedCabin={flight?.cabin} rateOption={rateOption} path={path} query={query} /> : <>
            {photoItems.length > 0 && <section className="property-photos" aria-labelledby="photos">
              <h2 id="photos">Photo references</h2>
              <OfferGallery key={id} items={photoItems} label="Hotel photos" className="hotel-photo-gallery" />
            </section>}
            <section id="rooms" className="hotel-rooms" aria-labelledby="availability">
              <h2 id="availability">Rooms for your stay</h2>
              <StayForm path={path} query={query} today={today} />
              {hasDates && !rooms?.length && <p className="catalog-empty" role="status">No rooms are available for that stay. Check the dates and occupancy, or try a different stay.</p>}
              <HotelRooms path={path} query={query} rooms={offer.rooms} rates={rooms ?? []} selected={room?.roomID} rateOption={rateOption} hasDates={hasDates} />
            </section>
          </>}
        </div>
        <OfferSummary kind={isFlight ? "fare" : "stay"} details={summaryDetails}
          hint={isFlight ? "Choose an available fare to view its price." :
            hasDates ? "Choose an available room rate to view your total." : "Choose stay dates and guests to see your total."}>
          {tripSelection && !canSave && <p className="detail-note">Trip drafts support up to 9 travelers.</p>}
          {canSave && !profile && <Link className="market-button" href={`/login?${new URLSearchParams({ returnTo: offerURL })}`}>Sign in to save to a trip</Link>}
          {profile?.customer && tripSelection && canSave &&
            <TripSelector key={`${option?.id ?? flight?.cabin ?? room?.roomID}:${travelerCount}`} selection={tripSelection} trips={trips}
              draft={value(query, "draft")} replacement={value(query, "replace")} travelers={travelerCount} />}
        </OfferSummary>
        {(!isFlight || schedule) && <div className="offer-detail-guides">
          {isFlight ? schedule && <FlightGuide schedule={schedule} reviews={offer.reviewSamples} /> : <HotelGuide offer={offer} location={location} />}
        </div>}
      </div>
      <PhotoCredits />
    </main>
  );
}
