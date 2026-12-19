import Link from "next/link";
import { requireProfile } from "../identity";
import { Planner } from "./planner";
import styles from "./planner.module.css";

export const metadata = { title: "AI planner | TravelOS" };

export default async function PlannerPage() {
  const profile = await requireProfile("/planner");
  return <main className={styles.page}>
    <header className={styles.header}>
      <h1>Trip planner</h1>
      <p>Build a round trip with flights and a stay in one place.</p>
    </header>
    {profile.customer ? <Planner /> : <p>Use a customer account to plan a trip. <Link href="/account">Go to account</Link></p>}
  </main>;
}
