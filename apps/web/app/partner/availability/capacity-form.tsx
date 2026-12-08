"use client";

import {useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {mutate,mutationError} from "../../mutation";
import type {InventoryRow} from "../workspace";

export function CapacityForm({tenant,row}:{tenant:string;row:InventoryRow}){
  const router=useRouter();
  const [editing,setEditing]=useState(false);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    setPending(true);setError("");
    try{
      await mutate(`/partners/${tenant}/availability`,"PATCH",{
        offer:row.offer,variant:row.variant,date:row.date,version:row.version,capacity:Number(form.get("capacity")),
      });
      setEditing(false);router.refresh();
    }catch(failure){setError(mutationError(failure,"Enter a valid capacity for this date."));}
    finally{setPending(false);}
  }
  if(!editing)return <button className="secondary-button" onClick={()=>setEditing(true)}>Edit capacity</button>;
  return <form method="post" onSubmit={save} className="workspace-inline">
    <label>New capacity<input name="capacity" type="number" min={Math.max(1,row.held+row.sold)} max={10000} defaultValue={row.capacity} required /></label>
    <button disabled={pending}>{pending?"Saving…":"Save capacity"}</button>
    <button type="button" className="secondary-button" disabled={pending} onClick={()=>{setEditing(false);setError("");}}>Cancel</button>
    {error&&<p role="alert" className="form-error">{error} <button type="button" onClick={()=>router.refresh()}>Reload</button></p>}
  </form>;
}
