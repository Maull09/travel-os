import Link from "next/link";
import type { ReactNode } from "react";
import type { RateInclusions } from "../../marketplace";
import { TravelIcon } from "../../travel-icons";

export function RateHighlights({ inclusions, product }: {
  inclusions?: RateInclusions | null; product: "hotel" | "flight";
}) {
  if (!inclusions) return null;
  const { refundable, reschedulable, mealIncluded, services = [] } = inclusions;
  const meal = product === "hotel" ? "Breakfast" : "Meal";
  if (refundable === undefined && reschedulable === undefined && mealIncluded === undefined && !services.length) return null;

  return <ul className="rate-highlights" aria-label={product === "hotel" ? "Room rate inclusions" : "Fare inclusions"}>
    {mealIncluded !== undefined && <li className="fact-line"><TravelIcon name="meal" />{meal} {mealIncluded ? "included" : "not included"}</li>}
    {refundable !== undefined && <li className="fact-line"><TravelIcon name="refund" />{refundable ? "Refundable" : "Non-refundable"}</li>}
    {reschedulable !== undefined && <li className="fact-line"><TravelIcon name="clock" />
      {reschedulable ? "Rescheduling allowed" : "Dates cannot be changed"}
    </li>}
    {services.map((service) => <li className="fact-line" key={service}><TravelIcon name="check" />{service}</li>)}
  </ul>;
}

export function RateConditions({ label, children }: { label: string; children: ReactNode }) {
  return <details className="rate-conditions"><summary>{label}</summary>{children}</details>;
}

export function RateChoiceCard({ name, context, children, conditions, price, href, selected }: {
  name: string; context: string; children: ReactNode; conditions?: ReactNode;
  price?: ReactNode; href?: string; selected?: boolean;
}) {
  return <li className={`rate-choice${selected ? " rate-choice-selected" : ""}`}>
    <h4>{name}</h4>
    <div className="rate-choice-benefits">{children}</div>
    {conditions}
    {price && <div className="rate-choice-pricing">
      <div className="offer-price">{price}</div>
      {selected ? <a className="market-button secondary-button" href="#stay-summary" aria-label={`Selected ${context}, ${name}. View summary`}>Selected · View summary</a> : href &&
        <Link className="market-button secondary-button" scroll={false} href={href} aria-label={`Select ${context}, ${name}`}>Select</Link>}
    </div>}
  </li>;
}
