"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/ui/Icon";
import { btn, field, label } from "@/ui/kit";
import { AccountPanel } from "../account/AccountPanel";
import { Brand } from "@/ui/Brand";

const subscribeHydration = () => () => {};

/**
 * One step in: your first name and the trip's passcode. An invite link can
 * carry the passcode after #code=, which never leaves the phone.
 */
export function JoinForm({
  tripId,
  tripName,
  hasPasscode,
  people,
  initialName = "",
  hasAccount = false,
}: {
  tripId: string;
  tripName: string;
  hasPasscode: boolean;
  people: string[];
  initialName?: string;
  hasAccount?: boolean;
  googleConfigured?: boolean;
}) {
  const name = useRef<HTMLInputElement>(null);
  const pass = useRef<HTMLInputElement>(null);
  const ready = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.hash.slice(1)).get("code");
    // Keep names and passcodes entered by the traveler or autofill before hydration.
    if (code && pass.current && !pass.current.value) pass.current.value = code;
    try {
      const last = localStorage.getItem("trip-name");
      if (last && !initialName && name.current && !name.current.value) name.current.value = last;
    } catch {
      // Not remembered on this phone.
    }
  }, [initialName]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.current || !pass.current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/t/${tripId}/join`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.current.value.trim(), passcode: pass.current.value }) });
      const body = await res.json();
      if (!res.ok) {
        setError({ field: body.field, message: body.error });
        return;
      }
      try {
        localStorage.setItem("trip-name", body.name);
      } catch {
        // Fine.
      }
      window.location.replace(`/t/${tripId}`);
    } catch {
      setError({ message: "Joining needs a connection. Try again when you have signal." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="flex flex-col gap-6 border-y border-line-strong bg-surface p-6 sm:p-8">
        <Brand />
        <div className="flex flex-col gap-2">
          <h1 className="display-heading text-4xl leading-tight wrap-anywhere sm:text-5xl">{tripName}</h1>
          <p className="text-base text-muted">
            {hasPasscode
              ? "Enter your first name and the passcode the group shared with you."
              : "You're the first one here. Choose a passcode for the group: anyone with the link will need it to see the trip."}
          </p>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className={label}>
            Your first name
            <input
              ref={name}
              defaultValue={initialName}
              autoComplete="given-name"
              maxLength={30}
              required
              readOnly={hasAccount}
              list="trip-people"
              aria-invalid={error?.field === "name"}
              className={`${field} text-lg ${hasAccount ? "bg-sunken text-muted" : ""}`}
            />
            <datalist id="trip-people">
              {people.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </label>
          <label className={label}>
            {hasPasscode ? "Passcode" : "New passcode for the trip"}
            <input
              type="password"
              ref={pass}
              autoComplete={hasPasscode ? "current-password" : "new-password"}
              minLength={4}
              required
              aria-invalid={error?.field === "passcode"}
              className={`${field} text-lg`}
            />
          </label>
          {error && (
            <p role="alert" className="text-base font-semibold text-danger">
              {error.message}
            </p>
          )}
          <button type="submit" disabled={!ready || busy} className={`${btn.primary} min-h-12 text-lg`}>
            {busy ? "Joining…" : hasPasscode ? "Join the trip" : "Set passcode and join"}
          </button>
        </form>
        <AccountPanel />
        <button type="button" className={`${btn.quiet} self-start`} onClick={() => window.location.assign(new URL("/?all=1", window.location.origin).href)}>
          <Icon name="back" className="size-4" />
          Back to your trips
        </button>
      </div>
    </main>
  );
}
