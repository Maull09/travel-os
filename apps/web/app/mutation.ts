"use client";

export class MutationError extends Error {
  constructor(public status:number, public code:string) { super(code); }
}

export async function mutate<T>(path:string,method:string,body:unknown):Promise<T> {
  const response=await fetch(`/api/v1${path}`,{
    method, headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
  });
  if(!response.ok){
    const error=await response.json().catch(()=>({code:"unavailable"}));
    throw new MutationError(response.status,error.code);
  }
  return response.status===204 ? undefined as T : response.json();
}

export function mutationError(error:unknown, invalid:string) {
  if (error instanceof MutationError) {
    if(error.status===401) return "Session expired. Sign in and try again.";
    if(error.code==="rate_overlap") return "This date range overlaps another rate for the same fare or room.";
    if(error.code==="rate_already_effective") return "This rate is already effective. Only future rates may change.";
    if(error.code==="capacity_below_reserved") return "Capacity must cover the rooms or seats already held and sold.";
    if(error.code==="offer_unavailable") return "This offer is no longer available. Return to the results and choose another.";
    if(error.code==="duplicate_offer") return "This offer is already in the trip on those dates.";
    if(error.code==="activity_ineligible") return "Check the activity’s age rules and the number of travelers in this trip.";
    if(error.code==="activity_schedule_conflict") return "This activity conflicts with the itinerary. Choose another time and leave room for transfers.";
    if(error.status===409) return "The record changed or is no longer editable. Reload its current version.";
    if(error.status===422 || error.status===400) return invalid;
    if(error.status===404) return "This record is no longer available in your workspace.";
  }
  return "The service is unavailable. Try again.";
}
