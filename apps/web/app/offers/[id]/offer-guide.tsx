import { TravelIcon } from "../../travel-icons";
import type { ReviewSample } from "../../marketplace";

const destinations: Record<string, { name: string; detail: string }[]> = {
  DPS: [
    { name: "Uluwatu", detail: "Clifftop temple grounds and coastal views." },
    { name: "Jatiluwih", detail: "Rice terraces in Tabanan." },
    { name: "Lake Bratan", detail: "A highland lake and the Ulun Danu temple." },
  ],
  CGK: [
    { name: "National Monument", detail: "Monas and Merdeka Square in central Jakarta." },
    { name: "Kota Tua", detail: "Historic streets and museums around Fatahillah Square." },
  ],
  UPG: [
    { name: "Losari", detail: "A waterfront promenade in Makassar." },
    { name: "Fort Rotterdam", detail: "A historic fort and museum complex." },
  ],
  SUB: [
    { name: "Surabaya City Hall", detail: "Civic architecture and landscaped grounds." },
    { name: "Jembatan Merah", detail: "A historic bridge in Surabaya's old trading district." },
  ],
};

const areaMaps: Partial<Record<string, { bbox: string; view: string }>> = {
  DPS: { bbox: "114.43,-8.93,115.72,-8.06", view: "9/-8.49/115.08" },
  CGK: { bbox: "106.67,-6.32,107.03,-6.07", view: "11/-6.19/106.85" },
  SUB: { bbox: "112.60,-7.37,112.87,-7.18", view: "11/-7.27/112.74" },
  UPG: { bbox: "119.37,-5.23,119.56,-5.04", view: "12/-5.14/119.46" },
};

export function LocationGuide({ destination, city, address }: { destination: string; city: string; address: string }) {
  const highlights = destinations[destination];
  const map = areaMaps[destination];
  const openMap = map ? `https://www.openstreetmap.org/#map=${map.view}`
    : `https://www.openstreetmap.org/search?${new URLSearchParams({ query: address })}`;
  return <section className="detail-panel property-section" aria-labelledby="location">
    <h2 id="location">Location</h2>
    <p className="fact-line"><TravelIcon name="pin" />{address}</p>
    <div className="location-map">
      {map && <iframe title={`Map of ${city}`} loading="lazy" referrerPolicy="no-referrer"
        src={`https://www.openstreetmap.org/export/embed.html?${new URLSearchParams({ bbox: map.bbox, layer: "mapnik" })}`} />}
      <a className="quiet-link" href={openMap}>Open map of {city}</a>
    </div>
    {highlights?.length ? <>
      <h3>Around {city}</h3>
      <ul className="location-list">{highlights.map(({ name, detail }) => (
        <li key={name}><strong>{name}</strong><p>{detail}</p></li>
      ))}</ul>
    </> : null}
  </section>;
}

export function ReviewSection({ reviews }: { reviews: ReviewSample[] }) {
  const average = reviews.length ? reviews.reduce((sum, review) => sum + review.score, 0) / reviews.length : 0;
  return <section className="detail-panel property-section" aria-labelledby="reviews">
    <h2 id="reviews">Reviews</h2>
    {reviews.length ? <>
      <p className="review-average"><TravelIcon name="star" /><strong>{average.toFixed(1)} / 5</strong> · {reviews.length} {reviews.length === 1 ? "review" : "reviews"}</p>
      <ul className="review-list">{reviews.map(({ id, title, body, score, travelerType }) => (
        <li key={id}>
          <div><h3>{title}</h3><span className="fact-line"><TravelIcon name="star" />{score} / 5</span></div>
          <p>{body}</p><small>{travelerType}</small>
        </li>
      ))}</ul>
    </> : <p className="detail-note">No reviews yet.</p>}
  </section>;
}

export function OfferFAQ({ items }: { items: { question: string; answer: string }[] }) {
  return <section className="detail-panel property-section" aria-labelledby="faq">
    <h2 id="faq">Frequently asked questions</h2>
    <div className="offer-faq">{items.map(({ question, answer }) => (
      <details key={question}><summary>{question}</summary><p>{answer}</p></details>
    ))}</div>
  </section>;
}
