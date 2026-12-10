import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { SiteNavigation } from "./site-navigation";

import "@fontsource-variable/manrope";
import "@fontsource-variable/playfair-display";
import "./globals.css";

export const metadata: Metadata = {
  title: "TravelOS",
  description: "Find flights and stays in Indonesia.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#site-content">Skip to content</a>
        <header className="site-header">
          <nav aria-label="Main navigation">
            <Link className="site-wordmark" href="/">TravelOS</Link>
            <SiteNavigation />
          </nav>
        </header>
        <div id="site-content" tabIndex={-1}>{children}</div>
      </body>
    </html>
  );
}
