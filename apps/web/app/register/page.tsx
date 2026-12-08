import { AuthForm } from "../auth-form";
import { safeWorkspace } from "../identity";

export default async function Register({ searchParams }: PageProps<"/register">) {
  return (
    <main className="identity-page">
      <AuthForm mode="register" returnTo={safeWorkspace((await searchParams).returnTo)} />
    </main>
  );
}
