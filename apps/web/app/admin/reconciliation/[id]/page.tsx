import Link from "next/link";
import { statusLabel } from "../../../bookings/data";
import { money } from "../../../marketplace";
import { operationTime, OperationRefresh } from "../../../operations-ui";
import { adminData, type Attempt } from "../../data";
import { RetryForm } from "./retry";

type Case=Attempt & {evidence:string;eligible:boolean;audit:{requestId:string;outcome:string;createdAt:string}[]};

export default async function ReconciliationCase({params}:PageProps<"/admin/reconciliation/[id]">) {
  const path=`/admin/reconciliation/${encodeURIComponent((await params).id)}`;
  const item=await adminData<Case>(path);
  return <>
    <h1>Reconciliation case</h1>
    <Link href="/admin/reconciliation">Back to reconciliation</Link>
    <OperationRefresh path={path}/>
    <section className="detail-panel">
      <h2>{statusLabel(item.operation)} · {statusLabel(item.status)}</h2>
      <p>Attempt <code>{item.id}</code></p>
      <p>{money.format(item.amountIDR)} · Provider evidence {statusLabel(item.evidence)}</p>
      <p>Next check {operationTime(item.nextCheckAt)}</p>
      <Link href={`/admin/bookings/${item.bookingId}`}>View booking</Link>
    </section>
    <section className="detail-panel"><h2>Retry reconciliation</h2><RetryForm id={item.id} eligible={item.eligible}/></section>
    <section className="detail-panel"><h2>Retry history</h2>
      {item.audit.length ? <ul>{item.audit.map(event=><li key={event.requestId}>{statusLabel(event.outcome)} · {operationTime(event.createdAt)} · <code>{event.requestId}</code></li>)}</ul>
        : <p>No retry requests.</p>}
    </section>
  </>;
}
