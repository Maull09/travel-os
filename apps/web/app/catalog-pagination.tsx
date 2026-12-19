import Link from "next/link";
import { pageSizes, searchHref, type Page, type SearchParams } from "./marketplace";

type ListingPage = { path: "/flights" | "/hotels" | "/activities"; params: SearchParams; page: Page<unknown> };
const format = new Intl.NumberFormat("en");

function listingLink(path: string, params: SearchParams, limit: number, cursor = 0) {
  return `${searchHref(path, { ...params, limit: limit === pageSizes[0] ? undefined : String(limit), cursor: cursor ? String(cursor) : undefined })}#catalog`;
}

export function CatalogPageOptions({ path, params, page }: ListingPage) {
  const first = page.items.length ? page.offset + 1 : 0;
  const last = page.items.length ? page.offset + page.items.length : 0;

  return <div className="catalog-page-options">
    <p>{first ? `${format.format(first)}–${format.format(last)} of ${format.format(page.total)} results` : `${format.format(page.total)} results`}</p>
    <nav aria-label="Results per page" className="catalog-page-size">
      <span>Per page</span>
      {pageSizes.map((size) => size === page.limit
        ? <span className="page-choice" key={size} aria-current="true">{size}</span>
        : <Link className="page-choice" key={size} aria-label={`Show ${size} results per page`}
          prefetch={false} href={listingLink(path, params, size)}>{size}</Link>)}
    </nav>
  </div>;
}

export function CatalogPagination({ path, params, page }: ListingPage) {
  const total = Math.ceil(page.total / page.limit);
  const current = Math.floor(page.offset / page.limit) + 1;
  const href = (number: number) => listingLink(path, params, page.limit, (number - 1) * page.limit);
  if (current > total && page.offset > 0) {
    return <p className="catalog-empty">This page is unavailable. <Link href={href(1)}>Return to the first page</Link>.</p>;
  }
  if (total < 2) return null;
  const nearby = [...new Set([1, current - 1, current, current + 1, total])]
    .filter((number) => number >= 1 && number <= total).sort((a, b) => a - b);
  return <nav className="catalog-pagination" aria-label="Result pages">
    {current > 1 ? <Link className="page-choice" prefetch={false} href={href(current - 1)}>Previous</Link>
      : <span className="page-choice" aria-disabled="true">Previous</span>}
    {nearby.map((number, index) => <span key={number} className="page-entry">
      {index > 0 && number > nearby[index - 1] + 1 && <span className="page-gap" aria-hidden="true">…</span>}
      {number === current ? <span className="page-choice" aria-current="page" aria-label={`Page ${number}`}>{number}</span>
        : <Link className="page-choice" aria-label={`Page ${number}`} prefetch={false} href={href(number)}>{number}</Link>}
    </span>)}
    {current < total ? <Link className="page-choice" prefetch={false} href={href(current + 1)}>Next</Link>
      : <span className="page-choice" aria-disabled="true">Next</span>}
  </nav>;
}
