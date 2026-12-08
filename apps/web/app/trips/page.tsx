import Link from "next/link";
import {money} from "../marketplace";
import {tripData,type TripSummary} from "./data";
import {TripRowForm} from "./trip-row-form";

export const metadata={title:"My trips | TravelOS"};
export default async function Trips(){
  const trips=await tripData<TripSummary[]>("/trips");
  return <main className="marketplace results-page">
    <h1>My trips</h1>
    <TripRowForm />
    {!trips.length?<section><h2>No trip drafts yet</h2><p>Start a draft here or find an offer to add.</p>
      <div className="results-actions"><Link href="/flights">Search flights</Link><Link href="/hotels">Search hotels</Link></div>
    </section>:<ul className="offer-list">{trips.map(trip=><li key={trip.id} className="offer-card">
      <div>
        <h2><Link href={`/trips/${trip.id}`}>{trip.title}</Link></h2>
        <p>{trip.route||"Route open"} · {trip.starts?`${trip.starts} to ${trip.ends}`:"Dates open"}</p>
        <p>{trip.itemCount} {trip.itemCount===1?"item":"items"} · Updated <time dateTime={trip.updated}>{trip.updated.slice(0,10)}</time></p>
        <TripRowForm key={trip.revision} trip={trip} />
      </div>
      <div className="offer-price"><strong>{money.format(trip.totalIDR)}</strong><span>estimated total</span>
        <Link href={`/trips/${trip.id}`} className="market-button">Open trip</Link>
      </div>
    </li>)}</ul>}
  </main>;
}
