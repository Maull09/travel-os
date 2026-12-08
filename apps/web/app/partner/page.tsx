import Link from "next/link";
import {localDate} from "../marketplace";
import {partnerData,workspace,workspaceLink,WorkspaceHeader,type InventoryRow,type Listing} from "./workspace";

export const metadata={title:"Partner overview | TravelOS"};
export default async function PartnerOverview({searchParams}:PageProps<"/partner">){
  const {tenant,memberships}=await workspace(await searchParams);
  const day=localDate(new Date().toISOString(),"Asia/Jakarta");
  const [catalog,inventory]=await Promise.all([
    partnerData<Listing[]>(tenant,"/catalog","/partner"),
    partnerData<InventoryRow[]>(tenant,`/availability?date=${day}`,"/partner"),
  ]);
  const published=catalog.filter(item=>item.state==="published");
  const low=inventory.filter(item=>item.capacity-item.held-item.sold<=3);
  return <main className="marketplace results-page">
    <WorkspaceHeader tenant={tenant} memberships={memberships} title="Partner overview" />
    <section><h2>Published offers</h2>
      {published.length?<ul>{published.slice(0,8).map(item=><li key={item.id}>
        <Link href={workspaceLink(`/partner/catalog/${item.id}`,tenant)}>{item.label??item.id}</Link>
      </li>)}</ul>:<p>No offers have been published.</p>}
    </section>
    <section><h2>Low availability for {day}</h2>
      {low.length?<ul>{low.map(item=><li key={`${item.offer}:${item.variant}`}>{item.label} · {item.variantLabel} · {item.capacity-item.held-item.sold} available</li>)}</ul>:<p>No inventory rows on this calendar date have three or fewer units available.</p>}
    </section>
    <section><h2>Recent catalog changes</h2>
      {catalog.length?<ul>{catalog.slice(0,5).map(item=><li key={item.id}>{item.label} · {item.state} · {item.updated}</li>)}</ul>:<p>No catalog changes yet.</p>}
    </section>
    <Link href="/account">Back to account</Link>
  </main>;
}
