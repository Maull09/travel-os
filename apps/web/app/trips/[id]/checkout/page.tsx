import Link from "next/link";
import { tripData, type Trip } from "../../data";
import { CheckoutReview } from "./checkout-review";

export const metadata = { title: "Review checkout | TravelOS" };

export default async function Checkout({ params }: PageProps<"/trips/[id]/checkout">) {
  const { id } = await params;
  const tripPath = `/trips/${encodeURIComponent(id)}`;
  const trip = await tripData<Trip>(tripPath, `${tripPath}/checkout`);
  return <main className="marketplace results-page checkout-page" id="main-content">
    <nav className="offer-back" aria-label="Breadcrumb">
      <Link className="quiet-link" href={tripPath}>Edit trip</Link>
    </nav>
    <header className="market-heading">
      <h1>Review checkout</h1>
      <p>{trip.title}</p>
    </header>
    {trip.items.length > 0 ? <CheckoutReview tripId={trip.id} revision={trip.revision} partySize={trip.travelers} /> :
      <p className="catalog-empty">Add a flight or stay to your trip to request a quote.</p>}
  </main>;
}
