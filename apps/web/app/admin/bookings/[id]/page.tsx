import Link from "next/link";
import { statusLabel } from "../../../bookings/data";
import { money } from "../../../marketplace";
import { operationTime, OperationRefresh } from "../../../operations-ui";
import { adminData, type AdminBooking, type Attempt } from "../../data";

type BookingDetail=AdminBooking & {timeline:{status:string;at:string}[];attempts:(Attempt & {requestId:string})[]};

export default async function AdminBookingDetail({params}:PageProps<"/admin/bookings/[id]">) {
  const path=`/admin/bookings/${encodeURIComponent((await params).id)}`;
  const booking=await adminData<BookingDetail>(path);
  return <>
    <h1>Booking detail</h1><p>Reference <code>{booking.id}</code></p>
    <Link href="/admin/bookings">Back to bookings</Link>
    <OperationRefresh path={path}/>
    <section className="detail-panel"><h2>{statusLabel(booking.status)}</h2>
      <p>Hold {statusLabel(booking.holdStatus)} · Expires {operationTime(booking.holdExpiresAt)}</p>
      <p>Total {money.format(booking.totalIDR)}</p></section>
    <section className="detail-panel"><h2>State history</h2><ol>{booking.timeline.map((event,index)=>
      <li key={index}>{statusLabel(event.status)} · {operationTime(event.at)}</li>)}</ol></section>
    <section className="detail-panel"><h2>Payment attempts</h2>
      {booking.attempts.length ? <ul>{booking.attempts.map(attempt=><li key={attempt.id}>
        <Link href={`/admin/reconciliation/${attempt.id}`}>{statusLabel(attempt.operation)} · {statusLabel(attempt.status)}</Link>
        <p>{money.format(attempt.amountIDR)} · Reference <code>{attempt.requestId}</code></p>
      </li>)}</ul> : <p>No payment attempts.</p>}
    </section>
  </>;
}
