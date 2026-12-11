import { displayDate, hotelRateName, money, pickParams, searchHref, stayFields, value, type Hotel, type NightlyRate, type PricedRateOption, type RateDetails, type RateOption, type RoomOverview, type SearchParams } from "../../marketplace";
import { Amenities } from "../../offer-cards";
import { TravelIcon } from "../../travel-icons";
import { roomGallery } from "../../travel-photos";
import { OfferGallery } from "./offer-gallery";
import { RateChoiceCard, RateConditions, RateHighlights } from "./rate-details";

export function StayForm({ path, query, today }: { path: string; query: SearchParams; today: string }) {
  const checkIn = value(query, "check_in");
  const checkOut = value(query, "check_out");
  return <form key={searchHref(path, pickParams(query, stayFields))} method="get" className="search-form" action={`${path}#availability`}>
    {["back", "draft", "replace"].map((field) => value(query, field) && (
      <input key={field} type="hidden" name={field} value={value(query, field)} />
    ))}
    <div className="search-fields hotel-dates">
      <label>Check-in<input type="date" name="check_in" min={today} defaultValue={checkIn} required /></label>
      <label>Check-out<input type="date" name="check_out" min={today} defaultValue={checkOut} required /></label>
      <label>Guests<input type="number" name="guests" min={1} max={24} defaultValue={value(query, "guests", "2")} required /></label>
      <label>Rooms<input type="number" name="rooms" min={1} max={8} defaultValue={value(query, "rooms", "1")} required /></label>
      <button>Check availability</button>
    </div>
  </form>;
}

function stayRateDetails(rate: RateDetails, nights: NightlyRate[]) {
  const groups = new Map<string, { details: RateDetails; dates: string[] }>();
  for (const night of nights ?? []) {
    const key = JSON.stringify([night.terms, night.inclusions]);
    const group = groups.get(key);
    if (group) group.dates.push(night.date);
    else groups.set(key, { details: night, dates: [night.date] });
  }

  if (groups.size < 2) {
    const details = groups.values().next().value?.details ?? rate;
    return {
      inclusions: details.inclusions,
      conditions: details.terms && <RateConditions label="Rate conditions"><p>{details.terms}</p></RateConditions>,
    };
  }
  return { conditions: <RateConditions label="Rate conditions by night">
      <ul className="rate-night-policies">
        {[...groups].map(([key, { details, dates }]) => <li key={key}>
          <strong>{dates.map(displayDate).join(", ")}</strong>
          <RateHighlights product="hotel" inclusions={details.inclusions} />
          {details.terms && <p>{details.terms}</p>}
        </li>)}
      </ul>
    </RateConditions>,
  };
}

type StayPrice = Pick<PricedRateOption, "unitIDR" | "totalIDR" | "nightlyRates">;

function HotelRateChoice({ name, room, rate, price, href, selected }: {
  name: string; room: string; rate: RateDetails; price?: StayPrice;
  href?: string; selected?: boolean;
}) {
  const nights = price?.nightlyRates ?? [];
  const variesByNight = nights.some((night) => night.nightlyIDR !== price?.unitIDR);
  const { inclusions, conditions } = stayRateDetails(rate, nights);
  return <RateChoiceCard name={name} context={room} href={href} selected={selected} conditions={conditions} price={price && <>
    <strong>{money.format(price.unitIDR)}</strong><span>{variesByNight ? "from, per room per night" : "per room per night"}</span>
    {price.totalIDR !== undefined && <span>{money.format(price.totalIDR)} stay total</span>}
  </>}>
    <RateHighlights product="hotel" inclusions={inclusions} />
  </RateChoiceCard>;
}

function roomChoices(room: RoomOverview, rate?: Hotel) {
  const standard = rate ?? room.standardRate;
  const options: (RateOption & Partial<PricedRateOption>)[] = rate ? rate.rateOptions ?? [] : room.rateOptions ?? [];
  const choices = options.map<{ id: string; name: string; details: RateDetails; price?: StayPrice }>((option) => ({
    id: option.id,
    name: option.name,
    details: option,
    price: option.unitIDR === undefined ? undefined : {
      unitIDR: option.unitIDR, totalIDR: option.totalIDR, nightlyRates: option.nightlyRates,
    },
  }));
  if (standard) choices.unshift({
    id: "", name: hotelRateName(rate?.nightlyRates ?? [standard]), details: standard,
    price: rate && { unitIDR: rate.nightlyIDR, totalIDR: rate.totalIDR, nightlyRates: rate.nightlyRates },
  });
  return choices.sort((a, b) => (a.price?.totalIDR ?? 0) - (b.price?.totalIDR ?? 0));
}

export function HotelRooms({ path, query, rooms, rates, selected, rateOption, hasDates }: {
  path: string; query: SearchParams; rooms: RoomOverview[]; rates: Hotel[]; selected?: string; rateOption: string; hasDates: boolean;
}) {
  if (!rooms.length) return <p className="catalog-empty">This property has no room types listed.</p>;
  const byRoom = new Map(rates.map((rate) => [rate.roomID, rate]));
  return <ul className="offer-list">
    {rooms.map((room) => {
      const rate = byRoom.get(room.id);
      const photos = roomGallery(room.demoGallery);
      const choices = rate || !hasDates ? roomChoices(room, rate) : [];
      return <li className={`offer-card room-card${photos.length ? " room-card-with-photo" : ""}`} id={`room-${room.id}`} key={room.id}>
        {photos.length > 0 && <div className="room-media">
          <OfferGallery items={photos.map((photo) => ({ photo, caption: photo.label }))}
            className="room-gallery" label={`${room.name} photos`} />
        </div>}
        <div className="offer-card-copy">
          <h3>{room.name}</h3>
          {room.description && <p>{room.description}</p>}
          <ul className="room-card-facts">
            <li className="fact-line"><TravelIcon name="guests" />Up to {room.occupancy} guests per room</li>
            {room.bedSetup && <li className="fact-line"><TravelIcon name="bed" />{room.bedSetup}</li>}
            {room.sizeM2 && <li className="fact-line"><TravelIcon name="size" />{room.sizeM2} m²</li>}
            {room.view && <li className="fact-line"><TravelIcon name="view" />{room.view}</li>}
          </ul>
          {room.features.length > 0 && <div className="room-amenities">
            <h4>Room amenities</h4><Amenities items={room.features} />
          </div>}
        </div>
        <div className="room-rate">
          {choices.length > 0 && <ul className="rate-choice-grid" aria-label={`${room.name} rates`}>
            {choices.map((choice) => <HotelRateChoice key={choice.id} name={choice.name} room={room.name} rate={choice.details}
              price={choice.price} selected={selected === room.id && rateOption === choice.id}
              href={rate && searchHref(path, { ...query, roomID: room.id, rate_option: choice.id })} />)}
          </ul>}
          {!hasDates && <a className="quiet-link room-date-link" href="#availability">Choose dates for rates</a>}
          {hasDates && !rate && <span className="detail-note">Unavailable for these dates</span>}
        </div>
      </li>;
    })}
  </ul>;
}
