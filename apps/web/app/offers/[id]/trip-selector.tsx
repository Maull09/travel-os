"use client";

import {useState,type FormEvent} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {mutate,mutationError} from "../../mutation";
import type {Selection,Trip,TripSummary} from "../../trips/data";

export function TripSelector({selection,trips,draft,replacement,travelers}:{
  selection:Selection;trips:TripSummary[];draft:string;replacement:string;travelers:number;
}){
  const router=useRouter();
  const intended=trips.find(trip=>trip.id===draft);
  const [open,setOpen]=useState(false);
  const [target,setTarget]=useState(intended?.id??(trips[0]?.id??"new"));
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState("");
  const [reload,setReload]=useState(false);
  const replacing=!!intended&&target===intended.id&&replacement!=="";
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const existing=trips.find(trip=>trip.id===target);
    setPending(true);setMessage("");setReload(false);
    try{
      const trip=target==="new"?
        await mutate<Trip>("/trips","POST",{title:String(data.get("title")).trim(),travelers:Number(data.get("travelers")),selection}):
        existing?
          await mutate<Trip>(`/trips/${existing.id}/items${replacing?`/${encodeURIComponent(replacement)}`:""}`,
            replacing?"PUT":"POST",{revision:existing.revision,selection}):
          null;
      if(!trip){setMessage("Choose an available draft.");return;}
      router.push(`/trips/${trip.id}`);
    }catch(error){
      setMessage(mutationError(error,"Check the selected offer, traveler count, or stay dates."));
      setReload((error as {status?:number})?.status===409);
    }finally{setPending(false);}
  }
  return <section aria-label="Save offer to trip">
    {!open?<button onClick={()=>setOpen(true)}>{replacement&&intended?"Replace trip item":"Add to trip"}</button>:
    <form method="post" className="search-form workspace-editor" onSubmit={submit} aria-busy={pending}>
      <fieldset disabled={pending}>
        <legend>{replacing?"Replace item in trip":"Choose a trip draft"}</legend>
        <div className="search-fields">
          <label>Trip draft<select value={target} onChange={event=>setTarget(event.target.value)}>
            {trips.map(trip=><option key={trip.id} value={trip.id}>{trip.title} ({trip.travelers} travelers)</option>)}
            <option value="new">New trip draft</option>
          </select></label>
          {target==="new"&&<>
            <label>Trip name<input name="title" maxLength={100} required /></label>
            <label>Travelers<input name="travelers" type="number" min={1} max={9} defaultValue={travelers} required /></label>
          </>}
        </div>
        <p>TravelOS checks the price and availability for the draft’s traveler count when you save.</p>
        <div className="results-actions">
          <button>{pending?"Checking availability…":replacing?"Confirm replacement":target==="new"?"Create draft and add":"Add to selected trip"}</button>
          <button type="button" className="secondary-button" onClick={()=>setOpen(false)}>Cancel</button>
        </div>
      </fieldset>
      {message&&<p role="alert" className="form-error">{message} {reload&&<button type="button" className="secondary-button" onClick={()=>router.refresh()}>Refresh drafts</button>}</p>}
      {intended&&<Link href={`/trips/${intended.id}`}>Back to this trip</Link>}
    </form>}
  </section>;
}
