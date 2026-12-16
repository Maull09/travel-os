import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export type Partner = { id: string; name: string; kind: "airline" | "hotel" };
type Profile = {
  id: string;
  email: string;
  displayName: string;
  customer: boolean;
  admin: boolean;
  partners: Partner[];
};

export async function identityRequest(path: string) {
  const token = (await cookies()).get("travelos_session")?.value;
  if (!token) return null;

  const apiUrl = process.env.API_URL ?? "http://127.0.0.1:8080";
  return fetch(`${apiUrl}/api/v1${path}`, {
    headers: { Cookie: `travelos_session=${encodeURIComponent(token)}` },
    cache: "no-store",
    signal: AbortSignal.timeout(4000),
  });
}

export async function requireProfile(returnTo: string): Promise<Profile> {
  const response = await identityRequest("/account");
  if (!response || response.status === 401) redirect(`/login?returnTo=${encodeURIComponent(safeWorkspace(returnTo)).replaceAll("%2F","/")}`);
  if (!response.ok) throw new Error("Account service unavailable");
  return response.json();
}

export function safeWorkspace(value: string | string[] | undefined) {
  if (typeof value !== "string" || value.length > 2048 || !value.startsWith("/") ||
    /[\\\u0000-\u0020]/.test(value) || value.startsWith("//")) return "/account";
  const route = new URL(value, "http://travelos.invalid");
  const allowed = ["/", "/account", "/partner", "/admin", "/flights", "/hotels", "/activities", "/trips", "/bookings", "/planner"];
  const offer = /^\/offers\/[a-f0-9-]{36}$/i.test(route.pathname);
  const activity = /^\/activities\/[a-f0-9-]{36}$/i.test(route.pathname);
  const partner = /^\/partner\/(?:catalog(?:\/(?:new|[a-f0-9-]{36}))?|availability|rates|reservations(?:\/[a-f0-9-]{36})?)$/i.test(route.pathname);
  const admin = /^\/admin\/(?:bookings(?:\/[a-f0-9-]{36})?|reconciliation(?:\/[a-f0-9-]{36})?|audit|incidents)$/i.test(route.pathname);
  const trip = /^\/trips\/[a-f0-9-]{36}(?:\/checkout)?$/i.test(route.pathname);
  const booking = /^\/bookings\/[a-f0-9-]{36}$/i.test(route.pathname);
  return (allowed.includes(route.pathname) || offer || activity || partner || admin || trip || booking) && route.origin === "http://travelos.invalid"
    ? route.pathname + route.search
    : "/account";
}
