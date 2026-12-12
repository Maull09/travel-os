"use client";

import { useState } from "react";

export function CopyRequest({id}:{id:string}) {
  const [status,setStatus]=useState("");
  return <><button className="market-button secondary-button" type="button" onClick={async()=>{
    try {await navigator.clipboard.writeText(id);setStatus("Request ID copied.");}
    catch {setStatus("Select the request ID to copy it.");}
  }}>Copy request ID</button><span role="status">{status}</span></>;
}
