"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useState,type FormEvent} from "react";
import {mutate,mutationError} from "../../mutation";
import type {Rate,RateTarget} from "../workspace";

export function RateForm({tenant,back,targets,rate}:{tenant:string;back:string;targets:RateTarget[];rate?:Rate}){
  const router=useRouter();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const prefix=`/partners/${tenant}/rates`;
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const target=targets[Number(data.get("target"))];
    const begins=String(data.get("begins"));
    const ends=String(data.get("ends"));
    if(ends<=begins||(!rate&&!target)){setError("Select a fare or room and a valid future date range.");return;}
    await update(rate?`${prefix}/${rate.id}`:prefix,rate?"PUT":"POST",{
      offer:rate?.offer??target.offer,variant:rate?.variant??target.variant,begins,ends,
      priceIDR:Number(data.get("price")),terms:String(data.get("terms")).trim(),version:rate?.version,
    });
  }
  async function update(path:string,method:string,body:unknown){
    setPending(true);setError("");
    try{await mutate(path,method,body);router.replace(back);router.refresh();}
    catch(failure){setError(mutationError(failure,"Enter a future date range, whole-IDR price and cancellation terms."));}
    finally{setPending(false);}
  }
  return <form method="post" className="search-form workspace-editor" onSubmit={save} aria-busy={pending}>
    <fieldset disabled={pending}><legend>{rate?"Manage future rate":"Create future rate"}</legend>
      <div className="search-fields">
        {rate?<p>{rate.label}</p>:<label>Fare or room<select name="target" required defaultValue=""><option value="">Select a published offer</option>
          {targets.map((target,index)=><option key={`${target.offer}:${target.variant}`} value={index}>{target.label}</option>)}
        </select></label>}
        <label>Effective date<input type="date" name="begins" defaultValue={rate?.begins} required /></label>
        <label>End date, exclusive<input type="date" name="ends" defaultValue={rate?.ends} required /></label>
        <label>Price (IDR)<input name="price" type="number" min={1} max={1000000000} defaultValue={rate?.priceIDR} required /></label>
        <label>Cancellation and rate terms<input name="terms" maxLength={1000} defaultValue={rate?.terms} required /></label>
      </div>
      <div className="results-actions">
        <button>{pending?"Saving…":"Save rate"}</button>
        {rate&&<button type="button" className="secondary-button" onClick={()=>{if(window.confirm("Archive this future rate?"))void update(`${prefix}/${rate.id}/archive`,"POST",{version:rate.version});}}>Archive future rate</button>}
        <Link href={back}>Cancel</Link>
      </div>
    </fieldset>
    {error&&<p role="alert" className="form-error">{error} <button type="button" className="secondary-button" onClick={()=>router.refresh()}>Reload</button></p>}
  </form>;
}
