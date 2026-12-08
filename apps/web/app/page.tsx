import Link from "next/link";

export default function Home() {
  return (
    <main className="preview">
      <h1>TravelOS</h1>
      <p>Local preview for simulated flights, hotels, and payments. Booking opens in a later phase.</p>
      <Link href="/account">Your account</Link>
    </main>
  );
}
