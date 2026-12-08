"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="identity-page">
      <h1>Service unavailable</h1>
      <p>Try again in a moment.</p>
      <button onClick={reset}>Try again</button>
      <p><Link href="/">Back to TravelOS</Link></p>
    </main>
  );
}
