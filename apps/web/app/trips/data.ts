import {notFound} from "next/navigation";
import {identityRequest,requireProfile} from "../identity";
import type {Flight,Hotel} from "../marketplace";

export type TripSummary = {
  id:string;title:string;travelers:number;revision:number;updated:string;
  itemCount:number;totalIDR:number;starts:string;ends:string;route:string;
};
export type Selection = {offer:string;cabin?:string;room?:string;checkIn?:string;checkOut?:string;rooms?:number;rateOption?:string;
  package?:string;slot?:string;adults?:number;children?:number;plannedAt?:string};
type TripActivity = {name:string;packageName:string;timezone:string;destination:string;venue:string;meetingPoint:string;
  startsAt:string;endsAt:string;meetingAt?:string;plannedAt?:string;adults:number;children:number};
type TripItem = {id:string;starts:string;ends:string;amountIDR:number;selection:Selection}&(
  {kind:"airline";details:Flight}|{kind:"hotel";details:Hotel}|{kind:"activity";details:TripActivity}
);
export type Trip = TripSummary & {items:TripItem[]};

export async function tripData<T>(path:string, returnTo=path){
  const profile=await requireProfile(returnTo);
  if(!profile.customer)notFound();
  const response=await identityRequest(path);
  if(!response || response.status===404)notFound();
  if(response.status===401){await requireProfile(returnTo);notFound();}
  if(!response.ok)throw Error("Trip service unavailable");
  return await response.json() as T;
}
