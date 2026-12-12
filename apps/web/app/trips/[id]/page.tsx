import Link from "next/link";
import {cabinLabel,hotelRateName,localTime,money,searchHref} from "../../marketplace";
import {tripData,type Trip} from "../data";
import {TripEditor,RemoveItem} from "./trip-editor";

export const metadata={title:"Trip draft | TravelOS"};
export default async function TripPage({params}:PageProps<"/trips/[id]">){
  const {id}=await params;
  const trip=await tripData<Trip>(`/trips/${encodeURIComponent(id)}`);
  const flights=trip.items.flatMap(item=>item.kind==="airline"?[item]:[]).sort((a,b)=>a.details.departure.localeCompare(b.details.departure));
  const hotels=trip.items.flatMap(item=>item.kind==="hotel"?[item]:[]).sort((a,b)=>a.starts.localeCompare(b.starts));
  const conflict=flights.some((item,i)=>i>0&&(
    Date.parse(flights[i-1].details.arrival)>Date.parse(item.details.departure)
    || flights[i-1].details.destination!==item.details.origin
  ));
  const overlappingStays=hotels.some((item,i)=>i>0&&hotels[i-1].ends>item.starts);
  const missingStay=hotels.some(hotel=>flights.some(flight=>flight.details.destination===hotel.details.destination)&&
    !flights.some(flight=>flight.details.destination===hotel.details.destination&&flight.ends<=hotel.starts));
  return <main className="marketplace results-page">
    <nav aria-label="Breadcrumb"><Link href="/trips">Back to my trips</Link></nav>
    <h1>{trip.title}</h1>
    <TripEditor key={trip.revision} trip={trip} />
    <div className="results-actions">
      <Link className="market-button" href={searchHref("/flights",{draft:trip.id,adults:String(trip.travelers)})}>Add flight</Link>
      <Link className="market-button" href={searchHref("/hotels",{draft:trip.id,guests:String(trip.travelers)})}>Add hotel</Link>
    </div>
    <div className="trip-grid">
      <section><h2>Itinerary</h2>
        {!trip.items.length?<p>Add a flight or stay to build your itinerary.</p>:
          <ol className="offer-list">{trip.items.map(item=>{
            const flight=item.kind==="airline"?item.details:null;
            const hotel=item.kind==="hotel"?item.details:null;
            const replace=flight?
              searchHref("/flights",{draft:trip.id,replace:item.id,origin:flight.origin,destination:flight.destination,departure_date:item.starts,adults:String(trip.travelers),cabin:flight.cabin}):
              searchHref("/hotels",{draft:trip.id,replace:item.id,destination:hotel?.destination,check_in:item.starts,check_out:item.ends,guests:String(trip.travelers),rooms:String(item.selection.rooms)});
            return <li key={item.id} className="offer-card">
              <div>
                <h3>{flight?`${flight.airline} ${flight.number}`:`${hotel?.name} · ${hotel?.room}`}</h3>
                {flight?<p>{localTime(flight.departure,flight.originZone)} {flight.origin} → {localTime(flight.arrival,flight.destinationZone)} {flight.destination}</p>:
                <p>{item.starts} to {item.ends} · {item.selection.rooms} {item.selection.rooms===1?"room":"rooms"}</p>}
                {flight && <p>{cabinLabel(flight.cabin)} · {flight.rateOptionName ?? "Standard"}</p>}
                {hotel && <p>{hotel.rateOptionName ?? hotelRateName(hotel.nightlyRates)}</p>}
                <Link href={replace}>Replace</Link>
              </div>
              <div className="offer-price"><strong>{money.format(item.amountIDR)}</strong><RemoveItem trip={trip.id} item={item.id} revision={trip.revision} /></div>
            </li>;
          })}</ol>}
      </section>
      <aside className="trip-estimate">
        <h2>Estimated total</h2>
        <p>{trip.travelers} travelers · {trip.itemCount} items</p>
        {trip.items.length>0&&<ul>{trip.items.map(item=><li key={item.id}>{item.kind==="airline"?"Flight":"Stay"} · {item.starts} · {money.format(item.amountIDR)}</li>)}</ul>}
        <strong>{money.format(trip.totalIDR)}</strong>
        <h3>Itinerary checks</h3>
        {!trip.items.length&&<p>Add at least one item to finish your draft.</p>}
        {conflict&&<p role="alert">Check flight connections. Flight times overlap or the airports do not connect.</p>}
        {overlappingStays&&<p role="alert">Some hotel stays overlap. Review the local stay dates.</p>}
        {missingStay&&<p role="alert">A hotel check-in starts before your flight arrives at its destination.</p>}
        {!!trip.items.length&&!conflict&&!overlappingStays&&!missingStay&&<p>No timeline conflicts detected.</p>}
        <p>Prices are estimates saved with the draft. Inventory remains available to other travelers.</p>
        {trip.items.length>0&&!conflict&&!overlappingStays&&!missingStay&&
          <Link className="market-button" href={`/trips/${trip.id}/checkout`}>Review checkout</Link>}
      </aside>
    </div>
  </main>;
}
