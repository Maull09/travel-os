import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "../identity";

export default async function AdminWorkspace() {
  const profile = await requireProfile("/admin");
  if (!profile.admin) notFound();
  return (
    <main className="identity-page">
      <h1>Admin workspace</h1>
      <Link href="/account">Back to account</Link>
    </main>
  );
}
