import Link from "next/link";
import { statusLabel } from "../../bookings/data";
import { searchHref, value } from "../../marketplace";
import { operationTime, OperationFilter, OperationPages, OperationRefresh, type OperationPage } from "../../operations-ui";
import { adminData, incidentReasons, type Attempt } from "../data";

export default async function Reconciliation({searchParams}:PageProps<"/admin/reconciliation">) {
  const query=await searchParams;
  const filters={status:value(query,"status"),reason:value(query,"reason"),offset:value(query,"offset")};
  const path="/admin/reconciliation";
  const href=searchHref(path,filters);
  const queue=await adminData<OperationPage<Attempt>>(href);
  return <>
    <h1>Reconciliation</h1>
    <form className="workspace-filter" action={path}>
      <OperationFilter name="status" label="Status" values={["intent","unknown"]} current={filters.status}/>
      <OperationFilter name="reason" label="Reason" values={incidentReasons} current={filters.reason}/>
      <button className="market-button">Apply filters</button>
    </form>
    <OperationRefresh path={href}/>
    {queue.items.length ? <ul className="operation-list">{queue.items.map(item=><li className="detail-panel" key={item.id}>
      <h2>{statusLabel(item.operation)} · {statusLabel(item.status)}</h2>
      <p>{statusLabel(item.reason)} · {item.ageMinutes} min in queue</p>
      <p>Next check {operationTime(item.nextCheckAt)}</p>
      <Link href={`${path}/${item.id}`}>Inspect attempt</Link>
    </li>)}</ul>:<p>No unresolved attempts match these filters.</p>}
    <OperationPages path={path} query={filters} nextOffset={queue.nextOffset}/>
  </>;
}
