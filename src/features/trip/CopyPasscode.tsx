"use client";

import { useRef, useState } from "react";
import { useTrip } from "@/client/store";
import { Icon } from "@/ui/Icon";
import { btn, field } from "@/ui/kit";

async function copyWhenReady(reading: Promise<string>, justSaved?: string) {
  const clipboard = navigator.clipboard;
  if (justSaved) return clipboard.writeText(justSaved);
  if (clipboard?.write && typeof ClipboardItem !== "undefined") {
    const text = reading.then((code) => new Blob([code], { type: "text/plain" }));
    try {
      // Start the clipboard write during the tap, before waiting for the server.
      await clipboard.write([new ClipboardItem({ "text/plain": text })]);
      return;
    } catch {
      // Some browsers only support writing plain text.
      void text.catch(() => {});
    }
  }
  await clipboard.writeText(await reading);
}

export function CopyPasscode({ justSaved, primary }: { justSaved?: string; primary?: boolean }) {
  const { tripId, online } = useTrip();
  const [feedback, setFeedback] = useState("");
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const copying = useRef(false);

  async function readPasscode(): Promise<string> {
    const response = await fetch(`/api/t/${tripId}/passcode`, { method: "POST", cache: "no-store" });
    if (response.status === 401 || response.status === 403) throw new Error("Sign in as the trip owner to copy the passcode.");
    if (!response.ok) throw new Error("Couldn’t load the passcode. Try again.");
    const { passcode } = await response.json();
    if (typeof passcode !== "string" || !passcode) throw new Error("Save a passcode once to enable copying here.");
    return passcode;
  }

  async function copy() {
    if (copying.current || (!justSaved && !online)) return;
    copying.current = true;
    setFeedback("");
    setManual("");
    setBusy(true);
    const reading = justSaved ? Promise.resolve(justSaved) : readPasscode();
    const [loaded, copied] = await Promise.allSettled([reading, copyWhenReady(reading, justSaved)]);
    if (loaded.status === "rejected") {
      setFeedback(loaded.reason instanceof Error ? loaded.reason.message : "Couldn’t load the passcode. Try again.");
    } else if (copied.status === "fulfilled") {
      setFeedback("Passcode copied.");
    } else {
      setManual(loaded.value);
      setFeedback("Select and copy the passcode below.");
    }
    copying.current = false;
    setBusy(false);
  }

  return (
    <div className="min-w-0">
      <button type="button" className={primary || justSaved ? btn.primary : btn.secondary} onClick={() => void copy()} disabled={busy || (!justSaved && !online)}>
        <Icon name="copy" className="size-4" />
        {busy ? "Copying…" : "Copy passcode"}
      </button>
      <p aria-live="polite" className={feedback ? "mt-2 text-sm text-muted" : "sr-only"}>{feedback}</p>
      {manual && (
        <input aria-label="Passcode to copy" className={`${field} mt-2`} value={manual} readOnly
          onFocus={(event) => event.currentTarget.select()} autoComplete="off" />
      )}
    </div>
  );
}
