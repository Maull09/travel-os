import { AuthForm } from "../auth-form";
import { safeWorkspace } from "../identity";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const query = await searchParams;
  return (
    <main className="identity-page">
      <AuthForm mode="login" returnTo={safeWorkspace(query.returnTo)} registered={query.registered === "1"} />
    </main>
  );
}
