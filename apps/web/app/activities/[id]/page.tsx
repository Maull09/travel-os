import Link from "next/link";
import { notFound } from "next/navigation";
import { identityRequest } from "../../identity";
import { TripSelector } from "../../offers/[id]/trip-selector";
import type { TripSummary } from "../../trips/data";
import { catalogRequest, displayDate, localTime, money, pickParams, searchHref, value } from "../../marketplace";
import { PhotoCredits, TravelImage } from "../../travel-photos";
import { activityFormat, activityPhoto, type ActivityDetail, type ActivityPackage, type ActivitySlot } from "../data";
import { PartyFields } from "../party-fields";
import styles from "../activities.module.css";

export const metadata = { title: "Activity details | TravelOS" };

type DraftContext = { offer:string; trips:TripSummary[] | null; draft:string; replacement:string;
  returnTo:string; adults:number; children:number; fixedDate:boolean; planned:string };

function Slot({ slot, zone, option, context }: { slot: ActivitySlot; zone: string; option: string; context: DraftContext }) {
  const status = { available: "Available", sold_out: "Sold out", ineligible: "Adults-only package" }[slot.status];
  const zoneName = new Intl.DateTimeFormat("en-GB", { timeZone:zone,timeZoneName:"longOffset" })
    .formatToParts(new Date(slot.startsAt)).find(part => part.type === "timeZoneName")?.value;
  const offset = zoneName?.slice(3) || "Z";
  return <li>
    <div className={styles.slotHeader}>
      <strong>{localTime(slot.startsAt, zone)} – {localTime(slot.endsAt, zone)}</strong>
      <span className={slot.status === "available" ? styles.available : styles.unavailable}>{status}</span>
    </div>
    {slot.meetingAt && <p>Meet at {localTime(slot.meetingAt, zone)}</p>}
    <p>{money.format(slot.adultIDR)} per adult{slot.childIDR !== undefined && ` · ${money.format(slot.childIDR)} per child`}</p>
    {slot.partyTotalIDR !== undefined && <p><strong>{money.format(slot.partyTotalIDR)}</strong> total for your group</p>}
    <p>{slot.cancellation}</p>
    {slot.status === "available" && (context.trips ?
      <TripSelector selection={{offer:context.offer,package:option,slot:slot.id,adults:context.adults,children:context.children}}
        trips={context.trips} draft={context.draft} replacement={context.replacement} travelers={context.adults+context.children}
        visit={context.fixedDate ? {date:slot.visitDate,offset,time:context.planned} : undefined} /> :
      <Link className="market-button" href={searchHref("/login", {returnTo:context.returnTo})}>Sign in to add</Link>)}
  </li>;
}

function PackageCard({ item, zone, date, context }: { item: ActivityPackage; zone: string; date: string; context:DraftContext }) {
  return <article className={styles.package}>
    <h3>{item.name}</h3>
    <ul className={styles.inclusions}>{item.inclusions.map(inclusion => <li key={inclusion}>{inclusion}</li>)}</ul>
    <p>{item.eligibility}</p>
    <p>{item.redemption}</p>
    {date ? item.slots.length ? <ul className={styles.slots}>{item.slots.map(slot => <Slot key={slot.id} slot={slot} zone={zone} option={item.id} context={context} />)}</ul>
      : <p>No slots on {displayDate(date)}. Choose another date above.</p> : <p>{item.cancellation}</p>}
  </article>;
}

export default async function ActivityPage({ params, searchParams }: PageProps<"/activities/[id]">) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  const choices = await searchParams;
  const back = value(choices, "back");
  const listing = /^\/activities(?:[?#]|$)/.test(back) && !/[\\\u0000-\u001f]/.test(back) ? back : "/activities";
  const path = `/activities/${id}`;
  const datedPath = searchHref(path, pickParams(choices, ["date", "adults", "children"]));
  let activity = await catalogRequest<ActivityDetail>(datedPath).catch(() => undefined);
  const invalid = activity === null && path !== datedPath;
  if (invalid) activity = await catalogRequest<ActivityDetail>(path).catch(() => undefined);
  if (activity === null) notFound();
  if (activity === undefined) return <main className="marketplace results-page">
    <h1>Activity unavailable</h1>
    <p>We couldn’t load this activity. <Link href={searchHref(path, choices)}>Try again</Link> or <Link href={listing}>browse activities</Link>.</p>
  </main>;
  const photo = activityPhoto(activity.imageKey);
  const date = invalid ? "" : value(choices, "date");
  const tripList = date ? await identityRequest("/trips").catch(() => null) : null;
  const context: DraftContext = {
    offer:id, trips:tripList?.ok ? await tripList.json() : null,
    draft:value(choices,"draft"), replacement:value(choices,"replace"),
    returnTo:searchHref(path, pickParams(choices, ["date","adults","children","draft","replace","planned","back"])),
    adults:Number(value(choices,"adults","1")), children:Number(value(choices,"children","0")),
    fixedDate:activity.format === "fixed_date", planned:value(choices,"planned"),
  };
  return <main className="marketplace results-page">
    <nav aria-label="Breadcrumb"><Link href={listing}>Back to activities</Link></nav>
    <header className="market-heading">
      <h1>{activity.name}</h1>
      <p>{activity.venue} · {activity.city} · {activityFormat(activity)}</p>
    </header>
    <div className={styles.detailIntro}>
      {photo && <figure>
        <div className={styles.heroPhoto}><TravelImage photo={photo} sizes="(min-width: 800px) 58vw, 100vw" preload /></div>
        <figcaption>{photo.label}</figcaption>
      </figure>}
      <section aria-labelledby="highlights-title">
        <h2 id="highlights-title">About this experience</h2>
        <p>{activity.description}</p>
        <dl><dt>Operating hours</dt><dd>{activity.operatingHours}</dd><dt>Local timezone</dt><dd>{activity.timezone}</dd></dl>
        <Link className="market-button" href="#packages">Compare packages</Link>
      </section>
    </div>
    <section id="packages" aria-labelledby="packages-title">
      <h2 id="packages-title">Packages and visit times</h2>
      <form className={styles.filters} action={path + "#packages"}>
        {listing !== "/activities" && <input type="hidden" name="back" value={listing} />}
        {context.draft && <input type="hidden" name="draft" value={context.draft} />}
        {context.replacement && <input type="hidden" name="replace" value={context.replacement} />}
        {context.planned && <input type="hidden" name="planned" value={context.planned} />}
        <PartyFields params={choices} />
        <button type="submit">Check availability</button>
      </form>
      {invalid && <p role="alert">Check the date and enter up to nine travelers, including at least one adult.</p>}
      {!date && !invalid && <p>Choose a visit date to see available times and the total price for your group.</p>}
      {!activity.packages.length ? <p>There are no published packages for this activity.</p> :
        <div className={styles.packages}>{activity.packages.map(item =>
          <PackageCard key={item.id} item={item} zone={activity.timezone} date={date} context={context} />)}</div>}
    </section>
    <section className={styles.meeting} aria-labelledby="meeting-title">
      <h2 id="meeting-title">Meeting point</h2>
      <p><strong>{activity.venue}</strong></p>
      <p>{activity.meetingPoint}</p>
    </section>
    <PhotoCredits />
  </main>;
}
