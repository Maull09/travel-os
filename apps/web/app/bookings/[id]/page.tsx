import { bookingData } from "../server";
import Link from "next/link";
import { bookingPath, type Booking } from "../data";
import { BookingStatus } from "./status";

export default async function BookingPage({params}:PageProps<"/bookings/[id]">) {
  const {id} = await params;
  const booking = await bookingData<Booking>(bookingPath(id));
  return <main className="marketplace results-page">
    <nav className="offer-back" aria-label="Breadcrumb"><Link className="quiet-link" href="/bookings">Back to bookings</Link></nav>
    <header className="market-heading"><h1>Booking details</h1><p className="booking-reference">Reference {booking.id}</p></header>
    <BookingStatus initial={booking}/>
  </main>;
}
