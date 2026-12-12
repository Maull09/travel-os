import { notFound } from "next/navigation";
import { identityRequest, requireProfile } from "../identity";

export async function adminData<T>(path:string) {
  const profile=await requireProfile(path);
  if (!profile.admin) notFound();
  const response=await identityRequest(path==="/admin" ? "/admin/" : path);
  if (!response || response.status===404 || response.status===403) notFound();
  if (!response.ok) throw Error("Operations data is unavailable");
  return await response.json() as T;
}

export type Attempt = {id:string;bookingId:string;operation:string;status:string;createdAt:string;nextCheckAt:string;reason:string;amountIDR:number;ageMinutes:number};
export type AdminBooking = {id:string;status:string;holdStatus:string;createdAt:string;holdExpiresAt:string;totalIDR:number};
export const bookingStates=["held","payment_pending","recovery_pending","confirmed","failed","expired","cancel_pending","cancelled"];
export const incidentReasons=["provider_unknown","worker_pending"];
