export type SearchParams = Record<string, string | string[] | undefined>;
export type Destination = { code: string; city: string; timezone: string; flights: boolean; hotels: boolean };
export type RateInclusions = {
  refundable?: boolean; reschedulable?: boolean; mealIncluded?: boolean; services?: string[];
};
export type RateDetails = { terms: string; inclusions?: RateInclusions | null };
export type NightlyRate = RateDetails & { date: string; nightlyIDR: number };
export type RateOption = RateDetails & { id: string; name: string };
export type PricedRateOption = RateOption & {
  unitIDR: number; totalIDR?: number; checkedBagKG?: number; nightlyRates?: NightlyRate[];
};
export type Flight = RateDetails & {
  id: string; airline: string; number: string; origin: string; destination: string;
  departure: string; arrival: string; originZone: string; destinationZone: string;
  stops: number; cabin: string; priceIDR: number; available: number; durationMinutes: number;
  originCity: string; destinationCity: string; carryOnKG?: number; checkedBagKG?: number; partyTotalIDR?: number;
  rateOptions?: PricedRateOption[]; rateOptionName?: string;
};
export type Property = {
  id: string; name: string; address: string; destination: string; amenities: string[];
  startingNightlyIDR?: number;
  sampleReviews?: { average: number; count: number } | null;
};
export type Hotel = Property & {
  roomID: string; room: string; timezone: string; occupancy: number; nightlyIDR: number; totalIDR: number; terms: string;
  nightlyRates?: NightlyRate[]; rateOptions?: PricedRateOption[]; rateOptionName?: string;
};
export type RoomOverview = {
  id: string; name: string; occupancy: number; features: string[];
  description?: string; bedSetup?: string; sizeM2?: number; view?: string; demoGallery?: "double" | "family";
  standardRate?: RateDetails;
  rateOptions?: RateOption[];
};
export type OfferOverview = {
  kind: "airline" | "hotel"; name: string; location: string; variants: string[]; rooms: RoomOverview[];
  address?: string; city?: string; timezone?: string; amenities: string[];
  description?: string; checkInTime?: string; checkOutTime?: string;
  houseRules: string[]; reviewSamples: ReviewSample[];
};
export type ReviewSample = { id: string; score: number; title: string; body: string; travelerType: string };
export type Page<T> = { items: T[]; nextCursor: number | null; total: number; offset: number; limit: number };
export const pageSizes = [6, 12, 24];

export function browsePage<T>(kind: "flights" | "hotels", params: SearchParams = {}) {
  return catalogRequest<Page<T>>(searchHref(`/catalog/${kind}`, {
    ...pageParams(params), destination: kind === "hotels" ? value(params, "destination") : undefined,
  }));
}

export function resultPage<T>(path: string, params: SearchParams) {
  return catalogRequest<Page<T>>(searchHref(path, { ...params, ...pageParams(params) }));
}

function pageParams(params: SearchParams) {
  const size = Number(value(params, "limit"));
  const limit = pageSizes.includes(size) ? size : pageSizes[0];
  const cursor = Number(value(params, "cursor", "0"));
  const offset = Number.isSafeInteger(cursor) && cursor > 0 ? Math.floor(cursor / limit) * limit : 0;
  return { cursor: String(offset), limit: String(limit) };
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

export function hotelRateName(rates: RateDetails[] = []) {
  const names = rates.map(({ inclusions }) => {
    if (inclusions?.refundable && inclusions.reschedulable) return "Flexible";
    if (inclusions?.mealIncluded === true) return "With breakfast";
    if (inclusions?.mealIncluded === false) return "Room only";
    return "Standard rate";
  });
  return names.length && names.every((name) => name === names[0]) ? names[0] : "Standard rate";
}

export function localDate(iso: string, zone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function localTime(iso: string, zone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(iso));
}

export function scheduleTime(iso: string, zone: string) {
  const date = new Date(iso);
  return {
    clock: new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(date),
    day: new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short" }).format(date),
  };
}

export function displayDate(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC", day: "numeric", month: "short",
  }).format(date);
}

export function dayDifference(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

export function cabinLabel(cabin: string) {
  return cabin.charAt(0).toUpperCase() + cabin.slice(1).replaceAll("_", " ");
}

export function flightDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export function offerAnchor(id: string) {
  return `offer-${id}`;
}

export function propertyLocation(city: string, address?: string) {
  return address && address !== city ? `${city} · ${address}` : city;
}

export const flightFields = ["trip", "origin", "destination", "departure_date", "return_date", "adults", "cabin","draft","replace"];
export const hotelFields = ["destination", "check_in", "check_out", "guests", "rooms","draft","replace"];
export const stayFields = ["check_in", "check_out", "guests", "rooms"];
export const flightFilters = ["stops", "airline", "depart_after", "depart_before", "min_price", "max_price", "sort"];
export const hotelFilters = ["amenity", "room", "min_price", "max_price", "sort"];

export function pickParams(params: SearchParams, fields: string[]): SearchParams {
  return Object.fromEntries(fields.map((key) => [key, params[key]]));
}
