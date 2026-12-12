import { notFound, redirect } from "next/navigation";
import { identityRequest, requireProfile } from "../identity";

export async function bookingData<T>(path: string) {
  const profile = await requireProfile(path);
  if (!profile.customer) notFound();
  const response = await identityRequest(path);
  if (response?.status === 401) redirect(`/login?${new URLSearchParams({returnTo:path})}`);
  if (!response || response.status === 404) notFound();
  if (!response.ok) throw Error("Booking information is unavailable");
  return await response.json() as T;
}
