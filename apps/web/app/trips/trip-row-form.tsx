"use client";

import {useRouter} from "next/navigation";
import {useState,type FormEvent} from "react";
import {mutate,mutationError} from "../mutation";
import type {Trip,TripSummary} from "./data";

export function TripRowForm({trip}:{trip?:TripSummary}){
  const router=useRouter();
  const [editing,setEditing]=useState(!trip);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const title=String(data.get("title")).trim();
    setPending(true);setError("");
    try{
      const result=await mutate<Trip>(trip?`/trips/${trip.id}`:"/trips",trip?"PATCH":"POST",
        trip?{title,revision:trip.revision}:{title,travelers:Number(data.get("travelers"))});
      if(trip){setEditing(false);router.refresh();}else router.push(`/trips/${result.id}`);
    }catch(failure){setError(mutationError(failure,"Enter a trip name and a valid traveler count."));}
    finally{setPending(false);}
  }
  async function remove(){
    if(!trip||!window.confirm(`Delete “${trip.title}”? This removes its draft itinerary.`))return;
    setPending(true);setError("");
    try{await mutate(`/trips/${trip.id}`,"DELETE",{revision:trip.revision});router.refresh();}
    catch(failure){setError(mutationError(failure,"This draft could not be deleted."));}
    finally{setPending(false);}
  }
  return <>
    {editing?<form method="post" onSubmit={save} className="workspace-filter">
      <label>{trip?"New trip name":"Trip name"}<input name="title" maxLength={100} defaultValue={trip?.title} required /></label>
      {!trip&&<label>Travelers<input name="travelers" type="number" min={1} max={9} defaultValue={1} required /></label>}
      <button disabled={pending}>{pending?"Saving…":trip?"Save name":"New trip"}</button>
      {trip&&<button type="button" className="secondary-button" disabled={pending} onClick={()=>setEditing(false)}>Cancel</button>}
    </form>:<div className="results-actions">
      <button className="secondary-button" disabled={pending} onClick={()=>setEditing(true)}>Rename</button>
      <button className="secondary-button" disabled={pending} onClick={()=>void remove()}>Delete draft</button>
    </div>}
    {error&&<p role="alert" className="form-error">{error} <button type="button" className="secondary-button" onClick={()=>router.refresh()}>Reload</button></p>}
  </>;
}
