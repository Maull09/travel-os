"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const explore = [["/flights", "Flights"], ["/hotels", "Hotels"]];
const activities = ["/activities", "Activities"];
const account = [["/planner", "AI planner"], ["/trips", "My trips"], ["/bookings", "Bookings"], ["/account", "Account"]];

export function SiteNavigation() {
  const pathname = usePathname();
  const current = (href: string) => pathname === href || pathname.startsWith(href + "/") ? "page" : undefined;

  return <>
    <div className="site-explore">
      {explore.map(([href, label]) => <Link key={href} href={href} aria-current={current(href)}>{label}</Link>)}
    </div>
    <div className="site-links">
      {[activities, ...account].map(([href, label]) => <Link key={href} href={href} aria-current={current(href)}>{label}</Link>)}
    </div>
    <details className="site-menu">
      <summary>Menu</summary>
      <div>
        {[activities, ...account].map(([href, label]) => (
          <Link key={href} href={href} aria-current={current(href)}
            onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}>{label}</Link>
        ))}
      </div>
    </details>
  </>;
}
