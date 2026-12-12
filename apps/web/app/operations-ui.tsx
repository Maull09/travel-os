import Link from "next/link";
import { searchHref, type SearchParams } from "./marketplace";

export type OperationPage<T> = {items:T[];nextOffset:number|null};
export const operationTime = (date:string) => new Date(date).toLocaleString("en-GB", {timeZone:"UTC"})+" UTC";

export function OperationPages({path,query,nextOffset}: {path:string;query:SearchParams;nextOffset:number|null}) {
  const offset = Number(query.offset ?? 0);
  return <nav className="results-actions" aria-label="Results pages">
    {offset>0 && <Link href={searchHref(path,{...query,offset:String(Math.max(0,offset-20))})}>Previous page</Link>}
    {nextOffset!==null && <Link href={searchHref(path,{...query,offset:String(nextOffset)})}>Next page</Link>}
  </nav>;
}

export function OperationFilter({name,label,values,current}: {name:string;label:string;values:string[];current?:string}) {
  return <label>{label}<select name={name} defaultValue={current ?? ""}>
    <option value="">All</option>
    {values.map(value=><option value={value} key={value}>{value.replaceAll("_"," ")}</option>)}
  </select></label>;
}

export function OperationRefresh({path}: {path:string}) {
  return <form action={path.split("?")[0]}>
    {[...new URLSearchParams(path.split("?")[1])].map(([name,value])=><input key={name} type="hidden" name={name} value={value}/>)}
    <button className="market-button secondary-button">Refresh</button>
  </form>;
}
