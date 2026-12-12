import Link from "next/link";
import { statusLabel } from "../../bookings/data";
import { searchHref, value } from "../../marketplace";
import { operationTime, OperationFilter, OperationPages, type OperationPage } from "../../operations-ui";
import { adminData } from "../data";
import { CopyRequest } from "./copy";

type AuditEntry={requestId:string;actor:string;action:string;resource:string;outcome:string;createdAt:string};

export default async function Audit({searchParams}:PageProps<"/admin/audit">) {
  const query=await searchParams;
  const filters={outcome:value(query,"outcome"),offset:value(query,"offset")};
  const path="/admin/audit";
  const audit=await adminData<OperationPage<AuditEntry>>(searchHref(path,filters));
  return <>
    <h1>Audit</h1>
    <form className="workspace-filter" action={path}>
      <OperationFilter name="outcome" label="Outcome" values={["scheduled","ineligible"]} current={filters.outcome}/>
      <button className="market-button">Apply filters</button>
    </form>
    {audit.items.length ? <ul className="operation-list">{audit.items.map(event=><li key={event.requestId} className="detail-panel">
      <h2>{statusLabel(event.action)} · {statusLabel(event.outcome)}</h2>
      <p>{operationTime(event.createdAt)}</p>
      <details><summary>Audit details</summary>
        <p>Actor <code>{event.actor}</code></p>
        <p>Request <code>{event.requestId}</code></p>
        <p><Link href={`/admin/reconciliation/${event.resource}`}>View attempt</Link></p>
        <CopyRequest id={event.requestId}/>
      </details>
    </li>)}</ul>:<p>No audit entries match these filters.</p>}
    <OperationPages path={path} query={filters} nextOffset={audit.nextOffset}/>
  </>;
}
