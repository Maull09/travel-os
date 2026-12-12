import { bookingData } from "./server";
import Link from "next/link";
import { money } from "../marketplace";
import { bookingPath, statusLabel } from "./data";

const filters = ["all", "upcoming", "past", "cancelled"];
type History = {items: {id:string; name:string; status:string; totalIDR:number}[]; nextOffset:number|null};

export default async function Bookings({searchParams}: PageProps<"/bookings">) {
  const values = await searchParams;
  const filter = typeof values.filter === "string" && filters.includes(values.filter) ? values.filter : "all";
  const offset = typeof values.offset === "string" && /^\d{1,4}$/.test(values.offset) ? values.offset : "0";
  const query = new URLSearchParams({filter, offset});
  const result = await bookingData<History>(`/bookings?${query}`);
  return <main className="marketplace results-page">
    <header className="market-heading"><h1>My bookings</h1></header>
    <nav className="offer-sections" aria-label="Booking filters">
      {filters.map((item) => <Link key={item} href={`/bookings?filter=${item}`} aria-current={item === filter ? "page" : undefined}>{statusLabel(item)}</Link>)}
    </nav>
    {result.items.length ? <ul className="offer-list">{result.items.map((booking) => <li className="offer-card" key={booking.id}>
      <div><h2>{booking.name}</h2><p>{statusLabel(booking.status)}</p><strong>{money.format(booking.totalIDR)}</strong></div>
      <Link className="market-button secondary-button" href={bookingPath(booking.id)}>View booking</Link>
    </li>)}</ul> : <p className="catalog-empty">No bookings in this view.</p>}
    <nav className="results-actions" aria-label="Booking pages">
      {Number(offset)>0 && <Link className="market-button secondary-button" href={`/bookings?filter=${filter}&offset=${Math.max(0,Number(offset)-20)}`}>Previous page</Link>}
      {result.nextOffset !== null && <Link className="market-button secondary-button" href={`/bookings?filter=${filter}&offset=${result.nextOffset}`}>Load more</Link>}
      <Link className="market-button" href="/trips">Start a trip</Link>
    </nav>
  </main>;
}
