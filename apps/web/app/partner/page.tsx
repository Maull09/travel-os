import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "../identity";

export default async function PartnerWorkspaces() {
  const profile = await requireProfile("/partner");
  if (!profile.partners.length) notFound();
  return (
    <main className="identity-page">
      <h1>Partner workspaces</h1>
      <ul>
        {profile.partners.map((partner) => <li key={partner.id}><Link href={`/partner/${partner.id}`}>{partner.name}</Link> ({partner.kind})</li>)}
      </ul>
      <Link href="/account">Back to account</Link>
    </main>
  );
}
