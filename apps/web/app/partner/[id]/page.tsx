import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { identityRequest, type Partner } from "../../identity";

export default async function PartnerWorkspace({ params }: PageProps<"/partner/[id]">) {
  const response = await identityRequest(`/partners/${encodeURIComponent((await params).id)}`);
  if (!response || response.status === 401) redirect("/login?returnTo=/partner");
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("Partner service unavailable");
  const partner: Partner = await response.json();
  return (
    <main className="identity-page">
      <h1>{partner.name}</h1>
      <p>{partner.kind === "airline" ? "Airline workspace" : "Hotel workspace"}</p>
      <p><Link href={`/partner?tenant=${partner.id}`}>Open workspace overview</Link></p>
      <Link href="/partner">Back to partner workspaces</Link>
    </main>
  );
}
