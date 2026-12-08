"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function AccountForm({ displayName }: { displayName: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<"save" | "logout" | null>(null);
  const [feedback, setFeedback] = useState({ text: "", error: false });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await send("save", { displayName: form.get("displayName") });
  }

  async function send(action: "save" | "logout", body?: { displayName: FormDataEntryValue | null }) {
    setPending(action);
    setFeedback({ text: "", error: false });
    try {
      const response = await fetch(action === "save" ? "/api/v1/account" : "/api/v1/auth/session", {
        method: action === "save" ? "PATCH" : "DELETE",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (response.status === 401 || (response.ok && action === "logout")) {
        router.replace("/login");
        router.refresh();
        return;
      }
      if (response.ok) {
        setFeedback({ text: "Display name saved.", error: false });
        router.refresh();
      } else {
        setFeedback({
          text: response.status === 422 ? "Enter a display name of up to 100 characters." : "Try again in a moment.",
          error: true,
        });
      }
    } catch {
      setFeedback({ text: "The account service is unavailable. Try again.", error: true });
    }
    setPending(null);
  }

  return (
    <form method="post" action="/api/v1/account" className="identity-form" onSubmit={submit} aria-busy={pending !== null}>
      <fieldset disabled={pending !== null}>
        <label>Display name<input name="displayName" defaultValue={displayName} autoComplete="name" required maxLength={100} /></label>
        <button type="submit">{pending === "save" ? "Saving…" : "Save display name"}</button>
        <button type="button" className="secondary-button" onClick={() => void send("logout")}>
          {pending === "logout" ? "Signing out…" : "Sign out"}
        </button>
      </fieldset>
      {feedback.text && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "form-error" : undefined}>{feedback.text}</p>}
    </form>
  );
}
