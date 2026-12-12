import Link from "next/link";
import { statusLabel } from "../../bookings/data";
import { money, searchHref, value } from "../../marketplace";
import { operationTime, OperationFilter, OperationPages, type OperationPage } from "../../operations-ui";
import { adminData, bookingStates, type AdminBooking } from "../data";

export default async function AdminBookings({searchParams}:PageProps<"/admin/bookings">) {
  const query=await searchParams;
  const filters={reference:value(query,"reference"),status:value(query,"status"),date:value(query,"date"),offset:value(query,"offset")};
  const path="/admin/bookings";
  const valid=!filters.reference || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(filters.reference);
  const data=await adminData<OperationPage<AdminBooking>>(valid ? searchHref(path,filters) : path);
  return <>
    <h1>Bookings</h1>
    <form className="workspace-filter" action={path}>
      <label>Booking reference<input name="reference" defaultValue={filters.reference}/></label>
      <OperationFilter name="status" label="Status" values={bookingStates} current={filters.status}/>
      <label>Booking date (UTC)<input name="date" type="date" defaultValue={filters.date}/></label>
      <button className="market-button">Apply filters</button>
    </form>
    {!valid ? <p role="alert">Enter the full booking reference.</p> : data.items.length ? <ul className="operation-list">{data.items.map(row=>
      <li className="detail-panel" key={row.id}>
        <h2>{statusLabel(row.status)}</h2><p>{operationTime(row.createdAt)} · {money.format(row.totalIDR)}</p>
        <Link href={`${path}/${row.id}`}>View booking <code>{row.id}</code></Link>
      </li>)}</ul> : <p>No bookings match these filters.</p>}
    {valid && <OperationPages path={path} query={filters} nextOffset={data.nextOffset}/>}
  </>;
}
