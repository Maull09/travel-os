"use client";

import {useEffect,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {mutate,mutationError} from "../../mutation";
import type {Destination} from "../../marketplace";
import {propertyFacilityGroups} from "../../property-facilities";
import type {CatalogDetail,Listing} from "../workspace";
import type {Partner} from "../../identity";
import {CatalogActions} from "./catalog-actions";

const cabins=["economy","premium_economy","business","first"];
const amenities=propertyFacilityGroups.flatMap(group=>group.items);

function localInput(date:string,zone:string){
  if(!date)return "";
  return new Intl.DateTimeFormat("sv-SE",{
    timeZone:zone,dateStyle:"short",timeStyle:"short",hourCycle:"h23",
  }).format(new Date(date)).replace(" ","T");
}

function localInstant(date:string,zone:string){
  const wall=Date.parse(date+"Z");
  if(!Number.isFinite(wall))throw Error("Invalid local time");
  let candidate=wall;
  for(let i=0;i<3;i++){
    const actual=Date.parse(localInput(new Date(candidate).toISOString(),zone)+"Z");
    if(actual===wall)return new Date(candidate).toISOString();
    candidate+=wall-actual;
  }
  throw Error("This local time does not exist in the airport timezone.");
}

export function OfferEditor({tenant,destinations,offer}:{tenant:Partner;destinations:Destination[];offer?:CatalogDetail}){
  const router=useRouter();
  const airline=tenant.kind==="airline";
  const f=offer?.flight;
  const h=offer?.hotel;
  const [origin,setOrigin]=useState(f?.origin??"");
  const [destination,setDestination]=useState(f?.destination??h?.destination??"");
  const [dirty,setDirty]=useState(false);
  const [pending,setPending]=useState(false);
  const [status,setStatus]=useState("");
  const [problem,setProblem]=useState("");
  const [reload,setReload]=useState(false);
  const editable=!offer||offer.state==="draft";
  const base=`/partners/${tenant.id}/catalog`;
  const back=`/partner/catalog?tenant=${tenant.id}`;
  const zone=(code:string)=>destinations.find(place=>place.code===code)?.timezone??"Asia/Jakarta";

  useEffect(()=>{
    if(!dirty)return;
    const warn=(event:BeforeUnloadEvent)=>event.preventDefault();
    const leave=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      if(event.target instanceof Element&&event.target.closest("a[href]")&&!window.confirm("Discard unsaved changes?")){
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload",warn);
    document.addEventListener("click",leave,true);
    return ()=>{
      window.removeEventListener("beforeunload",warn);
      document.removeEventListener("click",leave,true);
    };
  },[dirty]);

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const submitter=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
    const action=submitter?.value;
    const text=(key:string)=>String(form.get(key)??"").trim();
    const integer=(key:string)=>Number(text(key));
    setProblem("");setStatus("");setReload(false);
    try{
      let data:unknown;
      if(airline){
        const departure=localInstant(text("departure"),zone(origin));
        const arrival=localInstant(text("arrival"),zone(destination));
        if(origin===destination || arrival<=departure)throw Error("Choose different airports and an arrival after departure.");
        data={version:offer?.version,flight:{number:text("number").toUpperCase(),origin,destination,departure,arrival,
          stops:integer("stops"),cabin:text("cabin"),priceIDR:integer("price"),capacity:integer("capacity")}};
      }else{
        if(text("until")<=text("from"))throw Error("The end date must be after the first inventory date.");
        data={version:offer?.version,hotel:{
          name:text("name"),destination,address:text("address"),timezone:zone(destination),
          amenities:form.getAll("amenity"),room:text("room"),occupancy:integer("occupancy"),
          priceIDR:integer("price"),terms:text("terms"),from:text("from"),until:text("until"),capacity:integer("capacity"),
        }};
      }
      if(action==="validate"){setStatus("The fields are ready to save. The server validates inventory when you save or publish.");return;}
      if(action==="publish"&&!window.confirm("Save and publish this offer?"))return;
      setPending(true);
      const saved=await mutate<Listing>(offer?`${base}/${offer.id}`:base,offer?"PUT":"POST",data);
      setDirty(false);
      if(action==="publish"){
        try {await mutate(`${base}/${saved.id}/publish`,"POST",{version:saved.version});}
        catch(error){
          setProblem("The draft was saved, but publishing failed. Reopen the draft to try again.");
          setReload(true);
          if(!offer)router.replace(`/partner/catalog/${saved.id}?tenant=${tenant.id}`);
          throw error;
        }
      }
      if(action==="publish")router.replace(back);
      else if(!offer)router.replace(`/partner/catalog/${saved.id}?tenant=${tenant.id}`);
      else {setStatus("Draft saved.");router.refresh();}
    }catch(error){
      if(error instanceof Error&&error.constructor===Error&&error.message!=="Failed to fetch")setProblem(error.message);
      else {
        const message=mutationError(error,"Check times, dates, occupancy, price and capacity.");
        setProblem((previous)=>previous || message);
        if((error as {status?:number})?.status===409)setReload(true);
      }
    }finally{setPending(false);}
  }

  const locationOptions=<><option value="">Select an airport</option>{destinations.map(place=><option key={place.code} value={place.code}>{place.city} ({place.code})</option>)}</>;
  return <>
    {!editable&&<p>Manage published capacity and future rates from the calendar and rates pages.</p>}
    <form method="post" className="search-form workspace-editor" onSubmit={submit} onChange={()=>setDirty(true)} aria-busy={pending}>
      <fieldset disabled={pending||!editable}>
        <legend>{airline?"Flight schedule and fare":"Property, room and starting rate"}</legend>
        <div className="search-fields">
          {airline?<><label>Flight number<input name="number" defaultValue={f?.number} required pattern="[A-Za-z0-9]{2,8}" /></label>
          <label>Origin<select required value={origin} onChange={event=>setOrigin(event.target.value)}>{locationOptions}</select></label></>:<label>Property name<input name="name" defaultValue={h?.name} maxLength={120} required /></label>}
          <label>Destination<select required value={destination} onChange={event=>setDestination(event.target.value)}>{locationOptions}</select></label>
          {airline?<>
            <label>Local departure ({zone(origin)})<input type="datetime-local" name="departure" defaultValue={f?localInput(f.departure,zone(f.origin)):""} required /></label>
            <label>Local arrival ({zone(destination)})<input type="datetime-local" name="arrival" defaultValue={f?localInput(f.arrival,zone(f.destination)):""} required /></label>
            <label>Stops<input type="number" name="stops" min={0} max={2} defaultValue={f?.stops??0} required /></label>
            <label>Fare class<select name="cabin" defaultValue={f?.cabin??"economy"}>{cabins.map(cabin=><option key={cabin} value={cabin}>{cabin.replaceAll("_"," ")}</option>)}</select></label>
          </>:<>
            <label>Location<input name="address" defaultValue={h?.address} maxLength={200} required /></label>
            <label>Room type<input name="room" defaultValue={h?.room} maxLength={100} required /></label>
            <label>Guests per room<input name="occupancy" type="number" min={1} max={12} defaultValue={h?.occupancy} required /></label>
            <label>First night ({zone(destination)})<input name="from" type="date" defaultValue={h?.from} required /></label>
            <label>Inventory end date, exclusive<input name="until" type="date" defaultValue={h?.until} required /></label>
            <label>Rate and cancellation terms<input name="terms" defaultValue={h?.terms} maxLength={1000} required /></label>
          </>}
          <label>{airline?"Fare":"Nightly rate"} (IDR)<input name="price" type="number" min={1} max={1000000000} defaultValue={f?.priceIDR??h?.priceIDR} required /></label>
          <label>Capacity<input name="capacity" type="number" min={1} max={10000} defaultValue={f?.capacity??h?.capacity} required /></label>
        </div>
        {!airline&&<fieldset><legend>Amenities</legend><div className="amenity-options">{amenities.map(label=><label key={label}><input type="checkbox" name="amenity" value={label} defaultChecked={h?.amenities.includes(label)} />{label}</label>)}</div></fieldset>}
        <div className="results-actions">
          <button value="save">{pending?"Saving…":"Save draft"}</button>
          <button className="secondary-button" value="validate">Validate</button>
          <button className="secondary-button" value="publish">Publish</button>
        </div>
      </fieldset>
      {problem&&<p role="alert" className="form-error">{problem}</p>}
      {status&&<p role="status">{status}</p>}
      {reload&&<button type="button" className="secondary-button" onClick={()=>{setDirty(false);router.refresh();}}>Reload current version</button>}
      <Link href={back}>{editable?"Cancel":"Back to catalog"}</Link>
    </form>
    {offer&&<CatalogActions tenant={tenant.id} offer={offer} />}
  </>;
}
