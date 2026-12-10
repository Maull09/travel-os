export default function ResultsLoading() {
  return <main id="main-content" className="marketplace">
    <p role="status">Loading offers…</p>
    <div className="offer-list" aria-hidden="true">
      <div className="catalog-placeholder" />
      <div className="catalog-placeholder" />
      <div className="catalog-placeholder" />
    </div>
  </main>;
}
