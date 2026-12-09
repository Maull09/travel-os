import { Amenities } from "../../offer-cards";
import { propertyFacilityGroups } from "../../property-facilities";
import { TravelIcon } from "../../travel-icons";
import type { OfferOverview } from "../../marketplace";
import { LocationGuide, OfferFAQ, ReviewSection } from "./offer-guide";

export function HotelGuide({ offer, location }: { offer: OfferOverview; location: string }) {
  const hasRules = Boolean(offer.checkInTime || offer.checkOutTime || offer.houseRules.length);
  const facilities = propertyFacilityGroups.map(({ title, items }) => ({
    title, items: offer.amenities.filter((amenity) => items.includes(amenity.toLowerCase())),
  }));
  const categorized = new Set(facilities.flatMap(({ items }) => items));
  facilities.push({ title: "Other facilities", items: offer.amenities.filter((amenity) => !categorized.has(amenity)) });
  const faq = [
    { question: "How do I check room prices?", answer: "Enter your check-in, check-out, guests and rooms. Each available room shows its nightly rate and full stay total." },
    { question: "How many guests can stay in a room?", answer: "Each room card lists the maximum guests per room. Use your full party size when checking availability." },
    { question: "Is breakfast included?", answer: "Check the rate conditions for the room and dates you select. Property facilities describe what's available at the hotel." },
  ];
  if (offer.checkInTime && offer.checkOutTime) faq.unshift({
    question: "What time is check-in and check-out?",
    answer: `Check in from ${offer.checkInTime} and check out by ${offer.checkOutTime}, local property time.`,
  });
  return <>
    {offer.amenities.length > 0 && <section className="detail-panel property-section" aria-labelledby="property-facilities">
      <h2 id="property-facilities">Hotel facilities</h2>
      <div className="hotel-facility-groups">{facilities.filter(({ items }) => items.length > 0).map(({ title, items }) =>
        <div key={title}><h3>{title}</h3><Amenities items={items} /></div>
      )}</div>
    </section>}
    <LocationGuide destination={offer.location} city={offer.city ?? offer.location} address={location} />
    {hasRules && <section className="detail-panel property-section" aria-labelledby="house-rules">
      <h2 id="house-rules">House rules</h2>
      {(offer.checkInTime || offer.checkOutTime) && <dl className="room-facts">
        {offer.checkInTime && <div><dt className="fact-line"><TravelIcon name="clock" />Check-in from</dt><dd>{offer.checkInTime}</dd></div>}
        {offer.checkOutTime && <div><dt className="fact-line"><TravelIcon name="clock" />Check-out by</dt><dd>{offer.checkOutTime}</dd></div>}
      </dl>}
      {offer.houseRules.length > 0 && <ul className="house-rules">{offer.houseRules.map((rule) => <li key={rule}>{rule}</li>)}</ul>}
    </section>}
    <ReviewSection reviews={offer.reviewSamples} />
    <OfferFAQ items={faq} />
  </>;
}
