import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { identityRequest, requireProfile, type Partner } from "../identity";
import { searchHref, value, type SearchParams } from "../marketplace";

export async function workspace(query: SearchParams) {
  const profile = await requireProfile("/partner");
  if (!profile.partners.length) notFound();
  const selected = value(query, "tenant");
  const tenant = selected ? profile.partners.find((item) => item.id === selected) : profile.partners[0];
  if (!tenant) notFound();
  return {tenant, memberships: profile.partners};
}

export async function partnerData<T>(tenant: Partner, path: string, page: string): Promise<T> {
  const result = await identityRequest(`/partners/${tenant.id}${path}`);
  if (!result || result.status === 401) redirect(`/login?${new URLSearchParams({returnTo:page})}`);
  if (result.status === 404) notFound();
  if (!result.ok) throw Error("Workspace unavailable");
  return result.json();
}

export function workspaceLink(path: string, tenant: Partner, params: SearchParams = {}) {
  return searchHref(path,{...params,tenant:tenant.id});
}

export function WorkspaceHeader({tenant,memberships,title}: {tenant:Partner;memberships:Partner[];title:string}) {
  return <header className="workspace-heading">
    <h1>{title}</h1><p>{tenant.name} · {tenant.kind === "airline" ? "Airline partner" : "Hotel partner"}</p>
    <nav className="results-actions" aria-label="Workspace navigation">
      <Link href={workspaceLink("/partner",tenant)}>Overview</Link>
      <Link href={workspaceLink("/partner/catalog",tenant)}>Manage catalog</Link>
      <Link href={workspaceLink("/partner/availability",tenant)}>Open calendar</Link>
      <Link href={workspaceLink("/partner/rates",tenant)}>Manage rates</Link>
      <Link href={workspaceLink("/partner/reservations",tenant)}>Reservations</Link>
    </nav>
    {memberships.length>1 && <form className="workspace-filter" action="/partner">
      <label>Partner workspace<select name="tenant" defaultValue={tenant.id}>
        {memberships.map((item)=><option value={item.id} key={item.id}>{item.name}</option>)}
      </select></label><button>Switch workspace</button>
    </form>}
  </header>;
}

export type Listing = { id:string; kind:"airline"|"hotel"; state:"draft"|"published"|"archived"; version:number; label?:string; date?:string; updated?:string };
export type FlightDraft = {number:string;origin:string;destination:string;departure:string;arrival:string;stops:number;cabin:string;priceIDR:number;capacity:number};
export type HotelDraft = {name:string;destination:string;address:string;timezone:string;amenities:string[];room:string;occupancy:number;priceIDR:number;terms:string;from:string;until:string;capacity:number};
export type CatalogDetail = Listing & {flight?:FlightDraft;hotel?:HotelDraft};
export type InventoryRow = {offer:string;label:string;variant:string;variantLabel:string;date:string;zone:string;capacity:number;held:number;sold:number;version:number};
export type Rate = {id:string;offer:string;variant:string;label:string;begins:string;ends:string;priceIDR:number;terms:string;archived:boolean;version:number};
export type RateTarget = {offer:string;variant:string;label:string};
