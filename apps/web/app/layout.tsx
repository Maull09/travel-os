import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";

import "@fontsource-variable/manrope";
import "@fontsource-variable/playfair-display";
import "./globals.css";

export const metadata: Metadata = {
  title: "TravelOS",
  description: "Search simulated flights and stays in Indonesia.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#site-content">Skip to content</a>
        <header className="site-header">
          <nav aria-label="Main navigation">
            <Link className="site-wordmark" href="/">TravelOS</Link>
            <div className="site-links"><SearchNavigation /></div>
            <details className="site-menu">
              <summary>Menu</summary>
              <div><SearchNavigation /></div>
            </details>
          </nav>
        </header>
        <div id="site-content" tabIndex={-1}>{children}</div>
      </body>
    </html>
  );
}

function SearchNavigation() {
  return <>
    <Link href="/flights">Flights</Link>
    <Link href="/hotels">Hotels</Link>
    <Link href="/trips">My trips</Link>
    <Link href="/account">Account</Link>
  </>;
}
