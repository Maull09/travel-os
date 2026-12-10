import { Amenities } from "../../offer-cards";
import type { Flight } from "../../marketplace";
import { airportPhotos, TravelImage } from "../../travel-photos";

const airports: Partial<Record<string, { name: string; description: string; facilities: string[]; source: string }>> = {
  CGK: {
    name: "Soekarno–Hatta International Airport",
    description: "Serving Jakarta from Tangerang. The Skytrain connects the terminals and the airport railway station.",
    facilities: ["Skytrain", "Airport rail", "Prayer rooms", "Parking"],
    source: "https://soekarnohatta.injourneyairports.id/",
  },
  DPS: {
    name: "I Gusti Ngurah Rai International Airport",
    description: "Bali’s main airport has domestic and international terminals, with visitor information in international arrivals.",
    facilities: ["Wi-Fi", "Nursing rooms", "Children’s play areas", "Shops", "ATMs", "Currency exchange"],
    source: "https://bali-airport.com/id/kebijakan-pelayanan/download/1346#page=49",
  },
  SUB: {
    name: "Juanda International Airport",
    description: "Serving Surabaya from Sidoarjo. Shops and food outlets are listed by terminal in the airport directory.",
    facilities: ["Shops", "Food outlets", "Baggage trolleys", "Nursing rooms"],
    source: "https://www.juanda-airport.com/id/terminal-domestik",
  },
  UPG: {
    name: "Sultan Hasanuddin International Airport",
    description: "Serving Makassar and South Sulawesi. The airport provides terminal Wi-Fi and passenger lounges.",
    facilities: ["Wi-Fi", "Lounges", "Parking", "Food outlets", "Shops", "Prayer rooms"],
    source: "https://hasanuddin-airport.id/id/direktori-belanja-makanan/index",
  },
};

export function AirportGuide({ flight }: { flight: Flight }) {
  const stops = [
    { key: "departure", role: "Departure", code: flight.origin, city: flight.originCity },
    { key: "arrival", role: "Arrival", code: flight.destination, city: flight.destinationCity },
  ];

  return <section className="detail-panel property-section" aria-labelledby="airports">
    <h2 id="airports">Airport guide</h2>
    <div className="airport-guide-grid">
      {stops.map(({ key, role, code, city }) => {
        const airport = airports[code];
        const photo = airportPhotos[code];
        return <article className="airport-guide-card" key={key} id={`airport-${key}`}>
          {photo && <figure className="detail-photo">
            <div className="detail-photo-frame">
              <TravelImage photo={photo} sizes="(max-width: 767px) 90vw, 360px" />
            </div>
            <figcaption>{photo.label}</figcaption>
          </figure>}
          <p className="detail-note">{role} airport</p>
          <h3>{airport?.name ?? city} ({code})</h3>
          {airport && <>
            <p>{airport.description}</p>
            <h4>Airport facilities</h4>
            <Amenities items={airport.facilities} />
            <a className="quiet-link" href={airport.source}>Airport information</a>
          </>}
        </article>;
      })}
    </div>
  </section>;
}
