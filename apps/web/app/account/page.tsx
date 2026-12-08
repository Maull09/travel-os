import Link from "next/link";
import { requireProfile } from "../identity";
import { AccountForm } from "./account-form";

export default async function Account() {
  const profile = await requireProfile("/account");
  return (
    <main className="identity-page">
      <h1>Your account</h1>
      <p>{profile.email}</p>
      <AccountForm displayName={profile.displayName} />
      <h2>Workspaces</h2>
      <ul>
        {profile.customer && <li>Customer</li>}
        {profile.partners.map((partner) => <li key={partner.id}><Link href={`/partner/${partner.id}`}>{partner.name}</Link> ({partner.kind})</li>)}
        {profile.admin && <li><Link href="/admin">Admin</Link></li>}
      </ul>
    </main>
  );
}
