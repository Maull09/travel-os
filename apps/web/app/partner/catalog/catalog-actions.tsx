"use client";

import {useState} from "react";
import {useRouter} from "next/navigation";
import {mutate, mutationError} from "../../mutation";
import type {Listing} from "../workspace";

export function CatalogActions({tenant,offer}:{tenant:string;offer:Listing}) {
  const router=useRouter();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  async function change(action:"publish"|"archive") {
    if (!window.confirm(action==="publish" ? "Publish this offer?" : "Archive this offer? It will be hidden from search.")) return;
    setPending(true);setError("");
    try{
      await mutate(`/partners/${tenant}/catalog/${offer.id}/${action}`,"POST",{version:offer.version});
      router.refresh();
    }catch(failure){setError(mutationError(failure,"This offer needs valid future inventory before it can publish."));}
    finally{setPending(false);}
  }
  return <div className="row-actions">
    {offer.state==="draft"&&<button disabled={pending} onClick={()=>void change("publish")}>Publish</button>}
    {offer.state!=="archived"&&<button disabled={pending} className="secondary-button" onClick={()=>void change("archive")}>Archive</button>}
    {error&&<p role="alert" className="form-error">{error}</p>}
  </div>;
}
