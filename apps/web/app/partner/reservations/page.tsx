import Link from "next/link";
import { statusLabel } from "../../bookings/data";
import { displayDate, searchHref, value } from "../../marketplace";
import { OperationFilter, OperationPages, OperationRefresh, type OperationPage } from "../../operations-ui";
import { partnerData, workspace, workspaceLink, WorkspaceHeader } from "../workspace";

export type Reservation = {
  id:string;status:string;createdAt:string;
  lines:{name:string;starts:string;ends:string;quantity:number;unit:string;cabin?:string;departure?:string;arrival?:string;travelers:{firstName:string;lastName:string}[]}[];
};

export default async function Reservations({searchParams}:PageProps<"/partner/reservations">) {
  const query=await searchParams;
  const {tenant,memberships}=await workspace(query);
  const path="/partner/reservations";
  const filters={status:value(query,"status"),offset:value(query,"offset")};
  const href=workspaceLink(path,tenant,filters);
  const data=await partnerData<OperationPage<Reservation>>(tenant,searchHref("/reservations",filters),href);
  return <main className="marketplace results-page">
    <WorkspaceHeader tenant={tenant} memberships={memberships} title="Reservations"/>
    <form className="workspace-filter" action={path}>
      <input type="hidden" name="tenant" value={tenant.id}/>
      <OperationFilter name="status" label="Status" values={["confirmed","cancel_pending","cancelled"]} current={filters.status}/>
      <button className="market-button">Apply filters</button>
    </form>
    <OperationRefresh path={href}/>
    {data.items.length ? <ul className="operation-list">{data.items.map(row=><li className="detail-panel" key={row.id}>
      <h2>{row.lines.map(line=>line.name).join(" · ")}</h2>
      <p>{statusLabel(row.status)} · {displayDate(row.lines[0].starts)}</p>
      <Link href={workspaceLink(`${path}/${row.id}`,tenant)}>View reservation</Link>
    </li>)}</ul> : <p>No reservations match these filters.</p>}
    <OperationPages path={path} query={{...filters,tenant:tenant.id}} nextOffset={data.nextOffset}/>
  </main>;
}
