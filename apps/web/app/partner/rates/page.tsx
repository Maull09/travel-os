import Link from "next/link";
import {money,value} from "../../marketplace";
import {partnerData,workspace,workspaceLink,WorkspaceHeader,type Rate,type RateTarget} from "../workspace";
import {RateForm} from "./rate-form";

export const metadata={title:"Partner rates | TravelOS"};
export default async function Rates({searchParams}:PageProps<"/partner/rates">){
  const query=await searchParams;
  const {tenant,memberships}=await workspace(query);
  const [rows,targets]=await Promise.all([
    partnerData<Rate[]>(tenant,"/rates","/partner/rates"),
    partnerData<RateTarget[]>(tenant,"/rate-targets","/partner/rates"),
  ]);
  const status=value(query,"status");
  const filtered=rows.filter(item=>status!=="active"&&status!=="archived"||item.archived===(status==="archived"));
  const edit=rows.find(row=>row.id===value(query,"edit")&&!row.archived);
  const create=value(query,"new")==="1";
  const back=workspaceLink("/partner/rates",tenant,{status});
  return <main className="marketplace results-page">
    <WorkspaceHeader tenant={tenant} memberships={memberships} title="Rates" />
    <form className="workspace-filter" action="/partner/rates">
      <input type="hidden" name="tenant" value={tenant.id}/>
      <label>Status<select name="status" defaultValue={status}><option value="">All rates</option><option value="active">Current and future</option><option value="archived">Archived</option></select></label>
      <button>Filter</button>
    </form>
    {!!targets.length&&<Link href={workspaceLink("/partner/rates",tenant,{new:"1",status})} className="market-button">Create rate</Link>}
    {(edit||create)&&<RateForm key={edit?`${edit.id}:${edit.version}`:"new"} tenant={tenant.id} back={back} targets={targets} rate={edit} />}
    {!filtered.length?<p>{targets.length?"No rates match this filter.":"Publish an offer to add a future rate."}</p>:
    <div className="workspace-table" role="region" tabIndex={0} aria-label="Rates by offer">
      <table><thead><tr><th>Fare or room</th><th>Begins</th><th>Ends (exclusive)</th><th>Price</th><th>Terms</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{filtered.map(item=><tr key={item.id}>
        <td>{item.label}</td><td>{item.begins}</td><td>{item.ends}</td><td>{money.format(item.priceIDR)}</td><td>{item.terms}</td>
        <td>{item.archived?"Archived":"Scheduled or in effect"}</td>
        <td>{!item.archived&&<Link href={workspaceLink("/partner/rates",tenant,{edit:item.id,status})}>Manage rate</Link>}</td>
      </tr>)}</tbody></table>
    </div>}
  </main>;
}
