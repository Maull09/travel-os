import Link from "next/link";
import {searchHref,value} from "../../marketplace";
import {CatalogActions} from "./catalog-actions";
import {partnerData,workspace,workspaceLink,WorkspaceHeader,type Listing} from "../workspace";

export const metadata={title:"Partner catalog | TravelOS"};

export default async function Catalog({searchParams}:PageProps<"/partner/catalog">){
  const query=await searchParams;
  const {tenant,memberships}=await workspace(query);
  const search=value(query,"q").trim().toLowerCase();
  const state=value(query,"state");
  const filtered=await partnerData<Listing[]>(tenant,searchHref("/catalog",{q:search,state}),"/partner/catalog");
  return <main className="marketplace results-page">
    <WorkspaceHeader tenant={tenant} memberships={memberships} title="Partner catalog" />
    <Link href={workspaceLink("/partner/catalog/new",tenant)} className="market-button">Create offer</Link>
    <form className="workspace-filter" action="/partner/catalog">
      <input type="hidden" name="tenant" value={tenant.id} />
      <label>Find an offer<input name="q" defaultValue={search} /></label>
      <label>Status<select name="state" defaultValue={state}><option value="">All</option><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label>
      <button>Filter</button>
    </form>
    {!filtered.length ? <p>No offers match these filters.</p> :
    <div className="workspace-table" tabIndex={0} role="region" aria-label="Catalog offers">
      <table><thead><tr><th>Offer</th><th>State</th><th>Local date</th><th>Last updated (UTC)</th><th>Actions</th></tr></thead>
      <tbody>{filtered.map(item=><tr key={item.id}>
        <td><Link href={workspaceLink(`/partner/catalog/${item.id}`,tenant)}>{item.label ?? item.id}</Link></td><td>{item.state}</td>
        <td>{item.date||"—"}</td><td>{item.updated||"—"}</td>
        <td><Link href={workspaceLink(`/partner/catalog/${item.id}`,tenant)}>{item.state==="draft"?"Edit":"View"}</Link>
          <CatalogActions tenant={tenant.id} offer={item} /></td>
      </tr>)}</tbody></table>
    </div>}
  </main>;
}
