import type { ReactNode } from "react";
import { money } from "../../marketplace";

export type SummaryDetails = { name: string; facts: [string, ReactNode][]; total: number };

export function OfferSummary({ kind, details, hint, children }: {
  kind: "fare" | "stay"; details?: SummaryDetails; hint: string; children?: ReactNode;
}) {
  const title = kind === "fare" ? "Fare summary" : "Stay summary";
  return <aside className="offer-summary" id="stay-summary" tabIndex={-1} aria-labelledby="offer-summary-title">
    <header className="offer-summary-heading"><h2 id="offer-summary-title">{title}</h2></header>
    <div className="offer-summary-body">
      {details ? <>
        <h3 className="summary-selection">{details.name}</h3>
        <dl className="summary-facts">
          {details.facts.map(([label, description]) => (
            <div key={label}><dt>{label}</dt><dd>{description}</dd></div>
          ))}
        </dl>
        <div className="summary-total">
          <span>{kind === "fare" ? "Fare total" : "Stay total"}</span><strong>{money.format(details.total)}</strong>
        </div>
      </> : <p className="offer-summary-hint">{hint}</p>}
      {children}
    </div>
  </aside>;
}
