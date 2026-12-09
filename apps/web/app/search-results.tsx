import Link from "next/link";
import { flightFilters, hotelFilters, money, pickParams, searchHref, value, type SearchParams } from "./marketplace";
import { SearchFilters } from "./search-filters";

const filterLabels: Record<string, (text: string) => string> = {
  stops: (text) => text === "0" ? "Nonstop" : `Up to ${text} ${text === "1" ? "stop" : "stops"}`,
  airline: (text) => text,
  depart_after: (text) => `From ${text.padStart(2, "0")}:00`,
  depart_before: (text) => `Before ${text.padStart(2, "0")}:00`,
  min_price: (text) => `Min. ${money.format(Number(text))}`,
  max_price: (text) => `Max. ${money.format(Number(text))}`,
  room: (text) => text,
  amenity: (text) => text === "wifi" ? "Wi-Fi" : text.charAt(0).toUpperCase() + text.slice(1),
};

const sortLabels: Record<string, string> = {
  price: "Lowest price", departure: "Departure time", duration: "Shortest duration", name: "Property name",
};

export function ResultControls({ mode, params, base, back }: {
  mode: "flights" | "hotels"; params: SearchParams; base: SearchParams; back: string;
}) {
  const path = `/${mode}`;
  const filters = pickParams(params, mode === "flights" ? flightFilters : hotelFilters);
  const chips = Object.entries(filters).flatMap(([key, input]) => {
    if (key === "sort") return [];
    const entries = Array.isArray(input) ? Array.from(new Set(input)) : input ? [input] : [];
    return entries.map((entry) => {
      const remaining = entries.filter((item) => item !== entry);
      const label = filterLabels[key](entry);
      return { key: `${key}:${entry}`, label, href: searchHref(path, { ...base, ...filters, [key]: remaining }) };
    });
  });
  const sort = value(filters, "sort", "price");
  return <div className="result-controls">
    <SearchFilters key={searchHref(path, { ...base, ...filters })} mode={mode} base={base} params={filters} count={chips.length} />
    <span className="results-sort">Sort · {sortLabels[sort] ?? sortLabels.price}</span>
    {(chips.length > 0 || sort !== "price") && <Link className="quiet-link" href={searchHref(path, base)}>Clear filters</Link>}
    <Link className="quiet-link results-signin" href={`/login?${new URLSearchParams({ returnTo: back })}`}>Sign in and return to results</Link>
    {chips.length > 0 && <ul className="active-filters" aria-label="Applied filters">
      {chips.map(({ key, label, href }) => <li key={key}>
        <Link href={href} aria-label={`Remove ${label} filter`}>{label}<span aria-hidden="true">×</span></Link>
      </li>)}
    </ul>}
  </div>;
}
