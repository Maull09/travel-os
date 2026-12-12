import Link from "next/link";
import { adminData } from "./data";

export default async function OperationsOverview() {
  const counts=await adminData<{pending:number;recovery:number;unknown:number}>("/admin");
  return <>
    <h1>Operations overview</h1>
    <ul className="operation-list">{[
      ["Pending bookings",counts.pending,"/admin/bookings?status=payment_pending"],
      ["Bookings in recovery",counts.recovery,"/admin/bookings?status=recovery_pending"],
      ["Unknown payment attempts",counts.unknown,"/admin/reconciliation?status=unknown"],
    ].map(([label,count,href])=><li className="detail-panel" key={label}><h2>{count}</h2><Link href={String(href)}>{label}</Link></li>)}</ul>
  </>;
}
