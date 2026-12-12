"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

export function RetryForm({id,eligible}:{id:string;eligible:boolean}) {
  const router=useRouter();
  const operation=useRef<{key:string;reason:string}>(null);
  const locked=useRef(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [completed,setCompleted]=useState(false);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || !eligible) return;
    const reason=String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason) {setMessage("Enter a reason before confirming.");return;}
    if (operation.current?.reason!==reason) operation.current={key:crypto.randomUUID(),reason};
    locked.current=true;
    setBusy(true);
    setMessage("");
    try {
      const response=await fetch(`/api/v1/admin/reconciliation/${id}/retry`,{
        method:"POST",
        headers:{"Content-Type":"application/json","Idempotency-Key":operation.current.key},
        body:JSON.stringify({reason}),signal:AbortSignal.timeout(5000),
      });
      const result=await response.json() as {requestId?:string;outcome?:string};
      if (!result.requestId) throw Error("retry");
      setMessage((result.outcome==="scheduled" ? "Reconciliation scheduled." : "This attempt is no longer eligible.")+" Request "+result.requestId);
      setCompleted(true);
      router.refresh();
    } catch {
      setMessage("The request result is unavailable. Submit again with the same reason to check it.");
    } finally {
      locked.current=false;
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="workspace-filter">
    <label>Reason <input name="reason" maxLength={240} required disabled={!eligible || busy || completed}/></label>
    <label><span className="operation-confirm"><input type="checkbox" required disabled={!eligible || busy || completed}/> Confirm reconciliation retry</span></label>
    <button className="market-button" disabled={!eligible || busy || completed}>{busy ? "Scheduling…" : "Schedule retry"}</button>
    {!eligible && <p>Retry becomes available when provider evidence can be checked.</p>}
    <p role="status">{message}</p>
  </form>;
}
