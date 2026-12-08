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

export async function requireProfile(returnTo: "/account" | "/partner" | "/admin"): Promise<Profile> {
  const response = await identityRequest("/account");
  if (!response || response.status === 401) redirect(`/login?returnTo=${returnTo}`);
  if (!response.ok) throw new Error("Account service unavailable");
  return response.json();
}

export function safeWorkspace(value: string | string[] | undefined) {
  return value === "/partner" || value === "/admin" ? value : "/account";
}
