import Link from "next/link";

export default function AdminLayout({children}:{children:React.ReactNode}) {
  return <main className="marketplace results-page">
    <nav className="results-actions" aria-label="Operations navigation">
      <Link href="/admin">Overview</Link>
      <Link href="/admin/bookings">Bookings</Link>
      <Link href="/admin/reconciliation">Reconciliation</Link>
      <Link href="/admin/audit">Audit</Link>
      <Link href="/admin/incidents">Incidents</Link>
    </nav>
    {children}
  </main>;
}
