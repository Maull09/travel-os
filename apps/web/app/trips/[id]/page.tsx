import Link from "next/link";
import {cabinLabel,displayDate,hotelRateName,localTime,money,scheduleTime,searchHref} from "../../marketplace";
import {tripData,type Trip} from "../data";
import {TripEditor,RemoveItem} from "./trip-editor";

export const metadata={title:"Trip draft | TravelOS"};
export default async function TripPage({params}:PageProps<"/trips/[id]">){
  const {id}=await params;
  const trip=await tripData<Trip>(`/trips/${encodeURIComponent(id)}`);
  const flights=trip.items.flatMap(item=>item.kind==="airline"?[item]:[]).sort((a,b)=>a.details.departure.localeCompare(b.details.departure));
  const hotels=trip.items.flatMap(item=>item.kind==="hotel"?[item]:[]).sort((a,b)=>a.starts.localeCompare(b.starts));
  const activities=trip.items.filter(item=>item.kind==="activity");
  const days=Object.groupBy(trip.items,item=>item.starts);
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
      <Link className="market-button" href={searchHref("/activities",{draft:trip.id,destination:hotels[0]?.details.destination??flights[0]?.details.destination,adults:String(trip.travelers)})}>Add an activity</Link>
    </div>
    <div className="trip-grid">
      <section><h2>Itinerary</h2>
        {!trip.items.length?<p>Add a flight or stay to build your itinerary.</p>:
          Object.entries(days).map(([day,items])=><section key={day} aria-label={displayDate(day)}>
          <h3>{displayDate(day)}</h3>
          <ol className="offer-list">{items?.map(item=>{
            const flight=item.kind==="airline"?item.details:null;
            const hotel=item.kind==="hotel"?item.details:null;
            const activity=item.kind==="activity"?item.details:null;
            const replace=flight?
              searchHref("/flights",{draft:trip.id,replace:item.id,origin:flight.origin,destination:flight.destination,departure_date:item.starts,adults:String(trip.travelers),cabin:flight.cabin}):
              activity?searchHref(`/activities/${item.selection.offer}`,{draft:trip.id,replace:item.id,date:item.starts,adults:String(activity.adults),children:String(activity.children),
                planned:activity.plannedAt?scheduleTime(activity.plannedAt,activity.timezone).clock:undefined}):
              searchHref("/hotels",{draft:trip.id,replace:item.id,destination:hotel?.destination,check_in:item.starts,check_out:item.ends,guests:String(trip.travelers),rooms:String(item.selection.rooms)});
            return <li key={item.id} className="offer-card">
              <div>
                <h3>{flight?`${flight.airline} ${flight.number}`:activity?`${activity.name} · ${activity.packageName}`:`${hotel?.name} · ${hotel?.room}`}</h3>
                {flight?<p>{localTime(flight.departure,flight.originZone)} {flight.origin} → {localTime(flight.arrival,flight.destinationZone)} {flight.destination}</p>:
                activity?<><p>{localTime(activity.plannedAt??activity.meetingAt??activity.startsAt,activity.timezone)}
                  {!activity.plannedAt&&` – ${scheduleTime(activity.endsAt,activity.timezone).clock}`} · {activity.adults+activity.children} participants</p>
                  <p>{activity.venue} · {activity.meetingPoint}</p></>:
                <p>{item.starts} to {item.ends} · {item.selection.rooms} {item.selection.rooms===1?"room":"rooms"}</p>}
                {flight && <p>{cabinLabel(flight.cabin)} · {flight.rateOptionName ?? "Standard"}</p>}
                {hotel && <p>{hotel.rateOptionName ?? hotelRateName(hotel.nightlyRates)}</p>}
                <Link href={replace}>{activity?"Change date or time":"Replace"}</Link>
                {activity&&<Link href={searchHref("/activities",{draft:trip.id,replace:item.id,destination:activity.destination,date:item.starts,
                  adults:String(activity.adults),children:String(activity.children)})}>Replace activity</Link>}
              </div>
              <div className="offer-price"><strong>{money.format(item.amountIDR)}</strong><RemoveItem trip={trip.id} item={item.id} revision={trip.revision} /></div>
            </li>;
          })}</ol></section>)}
      </section>
      <aside className="trip-estimate">
        <h2>Estimated total</h2>
        <p>{trip.travelers} travelers · {trip.itemCount} items</p>
        {trip.items.length>0&&<ul>{trip.items.map(item=><li key={item.id}>{item.kind==="airline"?"Flight":item.kind==="activity"?"Activity":"Stay"} · {item.starts} · {money.format(item.amountIDR)}</li>)}</ul>}
        <strong>{money.format(trip.totalIDR)}</strong>
        <h3>Itinerary checks</h3>
        {!trip.items.length&&<p>Add at least one item to finish your draft.</p>}
        {conflict&&<p role="alert">Check flight connections. Flight times overlap or the airports do not connect.</p>}
        {overlappingStays&&<p role="alert">Some hotel stays overlap. Review the local stay dates.</p>}
        {missingStay&&<p role="alert">A hotel check-in starts before your flight arrives at its destination.</p>}
        {!!trip.items.length&&!conflict&&!overlappingStays&&!missingStay&&<p>No timeline conflicts detected.</p>}
        <p>Prices are estimates saved with the draft. Inventory remains available to other travelers.</p>
        {activities.length>0&&<p>Check travel time between venues and airports before checkout.</p>}
        {trip.items.length>0&&!conflict&&!overlappingStays&&!missingStay&&
          <Link className="market-button" href={`/trips/${trip.id}/checkout`}>Review checkout</Link>}
      </aside>
    </div>
  </main>;
}
