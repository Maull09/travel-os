export type SearchParams = Record<string, string | string[] | undefined>;
export type Destination = { code: string; city: string; timezone: string; flights: boolean; hotels: boolean };
export type Flight = {
  id: string; airline: string; number: string; origin: string; destination: string;
  departure: string; arrival: string; originZone: string; destinationZone: string;
  stops: number; cabin: string; priceIDR: number; available: number; durationMinutes: number;
  terms: string;
};
export type Hotel = {
  id: string; roomID: string; name: string; address: string; room: string; destination: string; timezone: string;
  occupancy: number; amenities: string[]; nightlyIDR: number; totalIDR: number; terms: string;
};
export type Page<T> = { items: T[]; nextCursor: number | null };

export async function resultPage<T>(path: string, params: SearchParams) {
  const cursor = Number(value(params, "cursor", "0"));
  if (!Number.isInteger(cursor) || cursor < 0 || cursor > 54) return null;
  const page = await catalogRequest<Page<T>>(searchHref(path, {
    ...params, cursor: undefined, limit: String(cursor + 6),
  }));
  if (page && page.nextCursor !== null && page.nextCursor > 54) page.nextCursor = null;
  return page;
}

export function value(params: SearchParams, key: string, fallback = "") {
  return typeof params[key] === "string" ? params[key] : fallback;
}

export function queryString(params: SearchParams) {
  const query = new URLSearchParams();
  for (const [key, item] of Object.entries(params)) {
    if (typeof item === "string" && item !== "") query.append(key, item);
    if (Array.isArray(item)) item.forEach((val) => query.append(key, val));
  }
  return query;
}

export function searchHref(path: string, params: SearchParams) {
  const query = queryString(params).toString();
  return query ? `${path}?${query}` : path;
}

export async function catalogRequest<T>(path: string): Promise<T | null> {
  const url = process.env.API_URL ?? "http://127.0.0.1:8080";
  const response = await fetch(`${url}/api/v1${path}`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
  if (response.status === 422 || response.status === 404) return null;
  if (!response.ok) throw new Error("Catalog unavailable");
  return response.json();
}

export const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

export function localDate(iso: string, zone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function localTime(iso: string, zone: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export const flightFields = ["trip", "origin", "destination", "departure_date", "return_date", "adults", "cabin","draft","replace"];
export const hotelFields = ["destination", "check_in", "check_out", "guests", "rooms","draft","replace"];

export function pickParams(params: SearchParams, fields: string[]): SearchParams {
  return Object.fromEntries(fields.map((key) => [key, params[key]]));
}
