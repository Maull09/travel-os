"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const explore = [["/flights", "Flights"], ["/hotels", "Hotels"]];
const account = [["/trips", "My trips"], ["/bookings", "Bookings"], ["/account", "Account"]];

export function SiteNavigation() {
  const pathname = usePathname();
  const current = (href: string) => pathname === href ? "page" : undefined;

  return <>
    <div className="site-explore">
      {explore.map(([href, label]) => <Link key={href} href={href} aria-current={current(href)}>{label}</Link>)}
    </div>
    <div className="site-links">
      {account.map(([href, label]) => <Link key={href} href={href} aria-current={current(href)}>{label}</Link>)}
    </div>
    <details className="site-menu">
      <summary>Menu</summary>
      <div>
        {account.map(([href, label]) => (
          <Link key={href} href={href} aria-current={current(href)}
            onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}>{label}</Link>
        ))}
      </div>
    </details>
  </>;
}
