import Image from "next/image";
import Link from "next/link";
import { SearchForm } from "./search-form";
import { catalogRequest, searchHref, value, type Destination } from "./marketplace";

export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const mode = value(params, "tab") === "hotels" ? "hotels" : "flights";
  const destination = value(params, "destination");
  const places = (await catalogRequest<Destination[]>("/destinations")) ?? [];
  const suggestions = places.filter((place) => place[mode]);
  return (
    <main id="main-content" className="marketplace home-market">
      <section className="travel-hero" aria-labelledby="home-title">
        <div>
          <h1 id="home-title">TravelOS</h1>
          <p>Find flights and stays across Indonesia.</p>
          <p className="travel-demo">Demo marketplace · simulated offers</p>
        </div>
        <figure>
          <Image src="/bali-lake-bratan.jpg" alt="Water temple on Lake Bratan in Bali" fill sizes="(max-width: 767px) 100vw, 45vw" preload />
          <figcaption>Lake Bratan, Bali</figcaption>
        </figure>
      </section>
      <section className="home-search" aria-label="Search travel">
        <nav className="search-tabs" aria-label="Travel type">
          <Link href={searchHref("/", { tab: "flights", destination })} aria-current={mode === "flights" ? "page" : undefined}>Flights</Link>
          <Link href={searchHref("/", { tab: "hotels", destination })} aria-current={mode === "hotels" ? "page" : undefined}>Hotels</Link>
        </nav>
        <SearchForm key={`${mode}:${destination}`} mode={mode} destinations={places} params={{destination}} now={new Date().toISOString()} />
      </section>
      {suggestions.length > 0 && <section className="destinations">
        <h2>Explore destinations</h2>
        <ul>{suggestions.map((place) => (
          <li key={place.code}><Link href={searchHref("/", { tab: mode, destination: place.code })}>{place.city} <span>{place.code}</span></Link></li>
        ))}</ul>
      </section>}
      <footer className="customer-footer">
        <span>TravelOS sandbox</span>
        <Link href="/login">Sign in</Link>
        <a href="https://commons.wikimedia.org/wiki/File:Pura_Ulun_Danu_Bratan-Bali.jpeg">Bali photograph by Jack Merridew</a>
      </footer>
    </main>
  );
}
