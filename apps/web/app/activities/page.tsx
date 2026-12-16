import Link from "next/link";
import { CatalogPageOptions, CatalogPagination } from "../catalog-pagination";
import { catalogRequest, money, pickParams, searchHref, value, type Destination, type Page } from "../marketplace";
import { PhotoCredits, TravelImage } from "../travel-photos";
import { activityFormat, activityPhoto, categories, type Activity } from "./data";
import { PartyFields } from "./party-fields";
import styles from "./activities.module.css";

export const metadata = { title: "Activities | TravelOS" };

export default async function ActivitiesPage({ searchParams }: PageProps<"/activities">) {
  const params = await searchParams;
  const filters = pickParams(params, ["destination", "category", "date", "limit", "cursor"]);
  const party = pickParams(params, ["date", "adults", "children", "draft", "replace"]);
  const [page, destinations] = await Promise.all([
    catalogRequest<Page<Activity>>(searchHref("/activities", filters)).catch(() => undefined),
    catalogRequest<Destination[]>("/destinations").catch(() => undefined),
  ]);
  return <main className="marketplace results-page">
    <header className="market-heading">
      <h1>Things to do</h1>
      <p>Explore places to visit, then check packages, times and prices for your group.</p>
    </header>
    <form className={styles.filters}>
      <label>Destination <select name="destination" defaultValue={value(params, "destination")}>
        <option value="">All destinations</option>
        {destinations?.map(item => <option key={item.code} value={item.code}>{item.city}</option>)}
      </select></label>
      <label>Category <select name="category" defaultValue={value(params, "category")}>
        <option value="">All categories</option>
        {categories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <PartyFields params={params} />
      {value(params, "draft") && <input type="hidden" name="draft" value={value(params, "draft")} />}
      {value(params, "replace") && <input type="hidden" name="replace" value={value(params, "replace")} />}
      <div className={styles.actions}><button type="submit">Find activities</button>
        <Link href="/activities">Clear filters</Link></div>
    </form>
    <section id="catalog" aria-labelledby="activity-results">
      <h2 id="activity-results">Explore activities</h2>
      {page === undefined ? <p role="alert">Activities are unavailable. <Link href={searchHref("/activities", params)}>Try again</Link>.</p> :
        !page ? <p role="alert">Check the destination, category and date, then try again.</p> :
        <>
          <CatalogPageOptions path="/activities" params={params} page={page} />
          {page.total === 0 && <p>No activities match your filters. <Link href="/activities">Browse all activities</Link></p>}
          <ul className={styles.grid}>{page.items.map(item => {
            const photo = activityPhoto(item.imageKey);
            const back = `${searchHref("/activities", { ...filters, ...party })}#activity-${item.id}`;
            return <li key={item.id} id={`activity-${item.id}`} className={styles.card}>
              {photo && <div className={styles.thumbnail}><TravelImage photo={photo} sizes="(min-width: 1050px) 33vw, (min-width: 640px) 50vw, 100vw" /></div>}
              <div className={styles.cardBody}>
                <p className={styles.meta}>{item.city} · {categories.find(([key]) => key === item.category)?.[1]}</p>
                <h3>{item.name}</h3>
                <p>{activityFormat(item)}</p>
                <footer>{item.startingAdultIDR !== undefined && <p>From <strong>{money.format(item.startingAdultIDR)}</strong> per adult</p>}
                  <Link className="market-button" href={searchHref(`/activities/${item.id}`, { ...party, back })}
                    aria-label={`View activity: ${item.name}`}>View activity</Link></footer>
              </div>
            </li>;
          })}</ul>
          <CatalogPagination path="/activities" params={params} page={page} />
        </>}
    </section>
    <PhotoCredits />
  </main>;
}
