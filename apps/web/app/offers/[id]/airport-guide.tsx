import type { Flight } from "../../marketplace";
import { FacilityIcon, TravelIcon } from "../../travel-icons";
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
    source: "https://ngurahrai.injourneyairports.id/",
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

  const complete = stops.every(({ code }) => airports[code] && airportPhotos[code]);

  return <section className="airport-guide property-section" aria-labelledby="airports">
    <h2 id="airports">Airport guide</h2>
    <div className="airport-guide-grid" data-complete={complete || undefined}>
      {stops.map(({ key, role, code, city }) => {
        const airport = airports[code];
        const photo = airportPhotos[code];
        const heading = `airport-${key}-name`;
        return <article className="airport-guide-card" key={key} id={`airport-${key}`} aria-labelledby={heading} tabIndex={-1}>
          <header className="airport-guide-heading">
            <div className="airport-guide-role"><span>{role} airport</span><strong>{code}</strong></div>
            <h3 id={heading}>{airport?.name ?? city}</h3>
          </header>
          {photo && <figure className="detail-photo airport-guide-photo">
            <div className="detail-photo-frame">
              <TravelImage photo={photo} sizes="(max-width: 767px) 90vw, 360px" />
            </div>
            <figcaption>{photo.label}</figcaption>
          </figure>}
          {airport && <>
            <p className="airport-guide-description">{airport.description}</p>
            <div className="airport-guide-facilities">
              <h4>Airport facilities</h4>
              <ul className="airport-facility-list">
                {airport.facilities.map((facility) => <li className="fact-line" key={facility}>
                  <FacilityIcon facility={facility} />{facility}
                </li>)}
              </ul>
            </div>
            <footer className="airport-guide-footer">
              <a className="market-button secondary-button" href={airport.source} aria-label={`Airport information for ${code}`}>
                Airport information<TravelIcon name="external" />
              </a>
            </footer>
          </>}
        </article>;
      })}
    </div>
  </section>;
}
