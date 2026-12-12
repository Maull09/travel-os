import Link from "next/link";
import { statusLabel } from "../../bookings/data";
import { searchHref, value } from "../../marketplace";
import { operationTime, OperationFilter, OperationRefresh, type OperationPage } from "../../operations-ui";
import { adminData, incidentReasons } from "../data";

type Incident={reason:string;age:string;count:number;oldest:string;caseId:string};

export default async function Incidents({searchParams}:PageProps<"/admin/incidents">) {
  const query=await searchParams;
  const filters={reason:value(query,"reason")};
  const path="/admin/incidents";
  const href=searchHref(path,filters);
  const incidents=await adminData<OperationPage<Incident>>(href);
  return <>
    <h1>Incidents</h1>
    <form className="workspace-filter" action={path}>
      <OperationFilter name="reason" label="Reason" values={incidentReasons} current={filters.reason}/>
      <button className="market-button">Apply filters</button>
    </form>
    <OperationRefresh path={href}/>
    {incidents.items.length ? <ul className="operation-list">{incidents.items.map(item=><li key={item.caseId} className="detail-panel">
      <h2>{statusLabel(item.reason)} · {item.age}</h2>
      <p>{item.count} unresolved · Oldest opened {operationTime(item.oldest)}</p>
      <Link href={`/admin/reconciliation/${item.caseId}`}>Inspect oldest case</Link>
    </li>)}</ul>:<p>No unresolved incidents match these filters.</p>}
  </>;
}
