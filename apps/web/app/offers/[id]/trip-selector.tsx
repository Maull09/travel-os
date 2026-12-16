"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {mutate,mutationError} from "../../mutation";
import type {Selection,Trip,TripSummary} from "../../trips/data";

export function TripSelector({selection,trips,draft,replacement,travelers,visit}:{
  selection:Selection;trips:TripSummary[];draft:string;replacement:string;travelers:number;
  visit?: {date:string;offset:string;time:string};
}){
  const router=useRouter();
  const intended=trips.find(trip=>trip.id===draft);
  const [open,setOpen]=useState(false);
  const [target,setTarget]=useState(intended?.id??(trips[0]?.id??"new"));
  const [draftTravelers,setDraftTravelers]=useState(String(travelers));
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState("");
  const [reload,setReload]=useState(false);
  const launcher=useRef<HTMLButtonElement>(null);
  const form=useRef<HTMLFormElement>(null);
  const restoreFocus=useRef(false);
  const selectedTrip=trips.find(trip=>trip.id===target);
  const replacing=!!intended&&target===intended.id&&replacement!=="";
  const selectedTravelers=selectedTrip?.travelers??Number(draftTravelers);
  useEffect(()=>{
    if(open) form.current?.querySelector<HTMLElement>("select, input")?.focus();
    else if(restoreFocus.current){
      launcher.current?.focus();
      restoreFocus.current=false;
    }
  },[open]);
  function close(){
    restoreFocus.current=true;
    setOpen(false);
    setDraftTravelers(String(travelers));
    setMessage("");
    setReload(false);
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const visitTime=String(data.get("visitTime") ?? "");
    const selectedOffer=visit&&visitTime?{...selection,plannedAt:`${visit.date}T${visitTime}:00${visit.offset}`}:selection;
    setPending(true);setMessage("");setReload(false);
    try{
      const trip=target==="new"?
        await mutate<Trip>("/trips","POST",{title:String(data.get("title")).trim(),travelers:Number(data.get("travelers")),selection:selectedOffer}):
        selectedTrip?
          await mutate<Trip>(`/trips/${selectedTrip.id}/items${replacing?`/${encodeURIComponent(replacement)}`:""}`,
            replacing?"PUT":"POST",{revision:selectedTrip.revision,selection:selectedOffer}):
          null;
      if(!trip){setMessage("Choose an available draft.");return;}
      router.push(`/trips/${trip.id}`);
    }catch(error){
      setMessage(mutationError(error,"Check the selected offer, traveler count, or stay dates."));
      setReload((error as {status?:number})?.status===409);
    }finally{setPending(false);}
  }
  return <section className="offer-trip-action" aria-label="Save offer to trip">
    {!open?<button className="market-button" ref={launcher} type="button" onClick={()=>setOpen(true)}>{replacement&&intended?"Replace trip item":"Add to trip"}</button>:
    <form ref={form} method="post" className="search-form workspace-editor offer-trip-form" onSubmit={submit} aria-busy={pending}>
      <fieldset disabled={pending}>
        <legend>{replacing?"Replace item in trip":trips.length?"Choose a trip draft":"New trip draft"}</legend>
        <div className="offer-trip-fields">
          {visit&&<label>Planned visit time (optional)<input type="time" name="visitTime" defaultValue={visit.time} /></label>}
          {trips.length>0&&<label className="offer-trip-target">Trip draft<select value={target} onChange={event=>setTarget(event.target.value)}>
            {trips.map(trip=><option key={trip.id} value={trip.id}>{trip.title} ({trip.travelers} travelers)</option>)}
            <option value="new">New trip draft</option>
          </select></label>}
          {target==="new"&&<>
            <label>Trip name<input name="title" maxLength={100} required /></label>
            <label>Travelers<input name="travelers" type="number" min={1} max={9} value={draftTravelers} onChange={event=>setDraftTravelers(event.target.value)} required /></label>
          </>}
        </div>
        {Number.isInteger(selectedTravelers)&&selectedTravelers>=1&&selectedTravelers<=9&&selectedTravelers!==travelers&&
          <p className="detail-note">The total will update for {selectedTravelers} {selectedTravelers===1?"traveler":"travelers"}.</p>}
        <div className="offer-trip-form-actions">
          <button className="market-button">{pending?"Checking availability…":replacing?"Confirm replacement":target==="new"?"Create draft and add":"Add to selected trip"}</button>
          <button type="button" className="market-button secondary-button" onClick={close}>Cancel</button>
        </div>
      </fieldset>
      {message&&<p role="alert" className="form-error">{message} {reload&&<button type="button" className="secondary-button" onClick={()=>router.refresh()}>Refresh drafts</button>}</p>}
      {intended&&<Link className="quiet-link" href={`/trips/${intended.id}`}>Back to this trip</Link>}
    </form>}
  </section>;
}
