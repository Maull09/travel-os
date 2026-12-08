import Link from "next/link";
import {localDate,value} from "../../marketplace";
import {partnerData,workspace,workspaceLink,WorkspaceHeader,type InventoryRow} from "../workspace";
import {CapacityForm} from "./capacity-form";

export const metadata={title:"Partner availability | TravelOS"};
export default async function Availability({searchParams}:PageProps<"/partner/availability">){
  const query=await searchParams;
  const {tenant,memberships}=await workspace(query);
  const supplied=value(query,"date");
  const today=localDate(new Date().toISOString(),"Asia/Jakarta");
  const day=/^\d{4}-\d{2}-\d{2}$/.test(supplied)&&Number.isFinite(Date.parse(supplied))?supplied:today;
  const shift=(offset:number)=>new Date(Date.parse(day)+offset*86_400_000).toISOString().slice(0,10);
  const rows=await partnerData<InventoryRow[]>(tenant,`/availability?date=${day}`,"/partner/availability");
  return <main className="marketplace results-page">
    <WorkspaceHeader tenant={tenant} memberships={memberships} title="Availability calendar" />
    <nav className="results-actions" aria-label="Calendar dates">
      <Link href={workspaceLink("/partner/availability",tenant,{date:shift(-1)})}>Previous date</Link>
      <time dateTime={day}>{day}</time>
      <Link href={workspaceLink("/partner/availability",tenant,{date:shift(1)})}>Next date</Link>
    </nav>
    <form className="workspace-filter" action="/partner/availability">
      <input type="hidden" name="tenant" value={tenant.id} />
      <label>Local calendar date<input type="date" name="date" defaultValue={day} required /></label>
      <button>Go to date</button>
    </form>
    {!rows.length?<p>No inventory has been set for this local date.</p>:
    <div className="workspace-table" role="region" tabIndex={0} aria-label="Availability by fare or room">
      <table><thead><tr><th>Offer</th><th>Fare or room</th><th>Local date</th><th>Capacity</th><th>Held</th><th>Sold</th><th>Available</th><th>Actions</th></tr></thead>
      <tbody>{rows.map(row=><tr key={`${row.offer}:${row.variant}:${row.date}`}>
        <td>{row.label}</td><td>{row.variantLabel}</td><td>{row.date} · {row.zone}</td><td>{row.capacity}</td>
        <td>{row.held}</td><td>{row.sold}</td><td>{row.capacity-row.held-row.sold}</td>
        <td><CapacityForm key={row.version} row={row} tenant={tenant.id} /></td>
      </tr>)}</tbody></table>
    </div>}
  </main>;
}
