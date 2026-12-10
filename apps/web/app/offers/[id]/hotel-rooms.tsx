import Link from "next/link";
import { displayDate, money, pickParams, searchHref, stayFields, value, type Hotel, type RoomOverview, type SearchParams } from "../../marketplace";
import { Amenities } from "../../offer-cards";
import { TravelIcon } from "../../travel-icons";
import { roomGallery } from "../../travel-photos";
import { OfferGallery } from "./offer-gallery";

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

export function HotelRooms({ path, query, rooms, rates, selected, hasDates }: {
  path: string; query: SearchParams; rooms: RoomOverview[]; rates: Hotel[]; selected?: string; hasDates: boolean;
}) {
  if (!rooms.length) return <p className="catalog-empty">This property has no room types listed.</p>;
  const byRoom = new Map(rates.map((rate) => [rate.roomID, rate]));
  return <ul className="offer-list">
    {rooms.map((room) => {
      const rate = byRoom.get(room.id);
      const photos = roomGallery(room.demoGallery);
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
          {rate ? <>
            <div className="offer-price">
              <strong>{money.format(rate.nightlyIDR)}</strong><span>from, per room per night</span>
              <span>{money.format(rate.totalIDR)} stay total</span>
            </div>
            <div className="room-rate-action">
              {selected === room.id ? <strong>Selected room</strong> :
                <Link className="market-button secondary-button" scroll={false}
                  href={searchHref(path, { ...query, roomID: room.id })}>Select room</Link>}
            </div>
            <div className="room-rate-terms">
              {rate.terms && <p>{rate.terms}</p>}
              {Boolean(rate.nightlyRates?.length) && <details className="nightly-breakdown">
                <summary>See rates by night</summary>
                <dl>{rate.nightlyRates?.map(({ date, nightlyIDR }) => (
                  <div key={date}><dt>{displayDate(date)}</dt><dd>{money.format(nightlyIDR)} per room</dd></div>
                ))}</dl>
              </details>}
            </div>
          </> : <span className="detail-note">{hasDates ? "Unavailable for these dates" : "Choose dates for rates"}</span>}
        </div>
      </li>;
    })}
  </ul>;
}
