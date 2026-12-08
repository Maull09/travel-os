"use client";

import {useRouter} from "next/navigation";
import {useState,type FormEvent} from "react";
import {mutate,mutationError} from "../../mutation";
import type {Trip} from "../data";

export function TripEditor({trip}:{trip:Trip}){
  const router=useRouter();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    setPending(true);setError("");
    try{
      await mutate(`/trips/${trip.id}`,"PATCH",{
        title:String(data.get("title")).trim(),travelers:Number(data.get("travelers")),revision:trip.revision,
      });
      router.refresh();
    }catch(failure){setError(mutationError(failure,"Check the name, traveler count, and capacity of selected offers."));}
    finally{setPending(false);}
  }
  return <form method="post" className="workspace-filter" onSubmit={save} aria-busy={pending}>
    <label>Trip name<input name="title" defaultValue={trip.title} required maxLength={100}/></label>
    <label>Travelers<input name="travelers" defaultValue={trip.travelers} type="number" min={1} max={9} required/></label>
    <button disabled={pending}>{pending?"Saving…":"Save trip"}</button>
    {error&&<p role="alert" className="form-error">{error} <button type="button" className="secondary-button" onClick={()=>router.refresh()}>Reload</button></p>}
  </form>;
}

export function RemoveItem({trip,item,revision}:{trip:string;item:string;revision:number}){
  const router=useRouter();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  async function remove(){
    if(!window.confirm("Remove this item from your trip draft?"))return;
    setPending(true);setError("");
    try{await mutate(`/trips/${trip}/items/${item}`,"DELETE",{revision});router.refresh();}
    catch(failure){setError(mutationError(failure,"This item could not be removed."));}
    finally{setPending(false);}
  }
  return <>
    <button className="secondary-button" disabled={pending} onClick={()=>void remove()}>{pending?"Removing…":"Remove"}</button>
    {error&&<p role="alert" className="form-error">{error} <button type="button" className="secondary-button" onClick={()=>router.refresh()}>Reload</button></p>}
  </>;
}
