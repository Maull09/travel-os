"use client";

export default function OperationError({reset}:{reset:()=>void}) {
  return <section className="marketplace detail-panel" aria-label="Page unavailable">
    <h1>This page is temporarily unavailable</h1>
    <button className="market-button" type="button" onClick={reset}>Try again</button>
  </section>;
}
