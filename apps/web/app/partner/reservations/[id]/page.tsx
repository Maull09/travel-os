import Link from "next/link";
import { statusLabel } from "../../../bookings/data";
import { displayDate } from "../../../marketplace";
import { operationTime, OperationRefresh } from "../../../operations-ui";
import { partnerData, workspace, workspaceLink, WorkspaceHeader } from "../../workspace";
import type { Reservation } from "../page";

export default async function ReservationDetail({params,searchParams}:PageProps<"/partner/reservations/[id]">) {
  const id=encodeURIComponent((await params).id);
  const {tenant,memberships}=await workspace(await searchParams);
  const href=workspaceLink(`/partner/reservations/${id}`,tenant);
  const reservation=await partnerData<Reservation>(tenant,`/reservations/${id}`,href);
  return <main className="marketplace results-page">
    <WorkspaceHeader tenant={tenant} memberships={memberships} title="Reservation detail"/>
    <Link href={workspaceLink("/partner/reservations",tenant)}>Back to reservations</Link>
    <section className="detail-panel">
      <h2>{statusLabel(reservation.status)}</h2>
      <p>Reference <code>{reservation.id}</code></p>
      <OperationRefresh path={href}/>
    </section>
    <ul className="operation-list">{reservation.lines.map((line,index)=><li className="detail-panel" key={index}>
      <h2>{line.name}</h2>
      <p>{displayDate(line.starts)} to {displayDate(line.ends)} · {line.quantity} {line.unit}{line.cabin && ` · ${statusLabel(line.cabin)}`}</p>
      {line.departure && <p>Departure {operationTime(line.departure)}</p>}
      {line.arrival && <p>Arrival {operationTime(line.arrival)}</p>}
      <h3>{tenant.kind==="hotel" ? "Lead guest" : "Travelers"}</h3>
      <ul>{line.travelers.map((traveler,index)=><li key={index}>{traveler.firstName} {traveler.lastName}</li>)}</ul>
    </li>)}</ul>
  </main>;
}
