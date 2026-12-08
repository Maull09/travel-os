"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type Props = {
  mode: "login" | "register";
  returnTo: string;
  registered?: boolean;
};

export function AuthForm({ mode, returnTo, registered }: Props) {
  const router = useRouter();
  const register = mode === "register";
  const returnQuery = new URLSearchParams({ returnTo });
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/v1/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      });
      if (response.ok) {
        router.replace(register ? `/login?registered=1&${returnQuery}` : returnTo);
        router.refresh();
        return;
      }
      if (response.status === 401) setError("Check your email and password.");
      else if (response.status === 422) setError("Check your name, email, and password.");
      else if (response.status === 429) setError("Too many attempts. Wait a moment and try again.");
      else setError("The account service is unavailable. Try again.");
    } catch {
      setError("The account service is unavailable. Try again.");
    }
    setPending(false);
  }

  return (
    <>
      <h1>{register ? "Create an account" : "Sign in"}</h1>
      {registered && <p role="status">You can now sign in. If you already had an account, use your existing password.</p>}
      {register && <p>Use a test email and a password unique to this sandbox.</p>}
      <form method="post" action={`/api/v1/auth/${mode}`} onSubmit={submit} className="identity-form" aria-busy={pending}>
        <fieldset disabled={pending}>
          {register && (
            <label>Display name<input name="displayName" autoComplete="name" required maxLength={100} /></label>
          )}
          <label>Email<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
          <label>
            Password
            <input
              name="password" type={visible ? "text" : "password"}
              autoComplete={register ? "new-password" : "current-password"}
              required minLength={register ? 15 : undefined} maxLength={1024}
              aria-describedby={register ? "password-hint" : undefined}
            />
          </label>
          {register && <small id="password-hint">Use at least 15 characters.</small>}
          <button type="button" className="secondary-button" onClick={() => setVisible(!visible)}>
            {visible ? "Hide password" : "Show password"}
          </button>
          <button type="submit">{pending ? "Please wait…" : register ? "Create account" : "Sign in"}</button>
        </fieldset>
        {error && <p role="alert" className="form-error">{error}</p>}
      </form>
      <p><Link href={`/${register ? "login" : "register"}?${returnQuery}`}>
        {register ? "Already have an account? Sign in" : "Create a sandbox account"}
      </Link></p>
    </>
  );
}
