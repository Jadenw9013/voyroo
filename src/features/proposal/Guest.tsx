"use client";

import { useEffect, useRef, useState } from "react";
import { useOnline } from "@/client/hooks";
import type { FeedbackContext, GuestAction, GuestView } from "@/domain/proposal";
import { Brand } from "@/ui/Brand";
import { btn } from "@/ui/kit";
import { Invitation } from "./Invitation";
import { answers, availability, Reply } from "./Reply";

export function Guest({ tripId }: { tripId: string }) {
  const online = useOnline();
  const [view, setView] = useState<GuestView | null>(null);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [editing, setEditing] = useState<{ context?: FeedbackContext } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const tag = useRef("");
  const actor = useRef("");
  const generation = useRef(0);
  const pending = useRef(false);
  const focus = useRef<HTMLElement | null>(null);
  const url = "/api/r/" + encodeURIComponent(tripId);

  useEffect(() => {
    let controller: AbortController | undefined;
    const check = async () => {
      if (document.hidden || pending.current) return;
      if (!navigator.onLine) {
        setError("Reconnect to check this invitation.");
        return;
      }
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal;
      const at = ++generation.current;
      try {
        const token = location.hash.slice(1);
        const response = await fetch(url, {
          headers: { "X-Proposal-Token": token, ...(tag.current && { "If-None-Match": tag.current }) },
          cache: "no-store",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        });
        const result = response.status === 304 ? null : await response.json();
        if (signal.aborted || at !== generation.current) return;
        if (response.status === 304) {
          setError("");
          return;
        }
        if (!response.ok) {
          if ([404, 403, 401, 410].includes(response.status)) {
            setView(null);
            setEditing(null);
            setReceipt("");
            tag.current = "";
          }
          setError(result.error || "Couldn’t check this invitation.");
          return;
        }
        tag.current = response.headers.get("etag") || "";
        if (actor.current && actor.current !== result.browser) {
          setEditing(null);
          setReceipt("");
        }
        actor.current = result.browser;
        setView(result);
        setError("");
      } catch {
        if (!signal.aborted && at === generation.current) setError("Couldn’t check this invitation. Reconnect and try again.");
      }
    };
    const reset = () => {
      controller?.abort();
      generation.current++;
      tag.current = "";
      setView(null);
      setEditing(null);
      setReceipt("");
    };
    const change = () => {
      reset();
      void check();
    };
    const storage = (e: StorageEvent) => {
      if (e.key === "voyroo:logout") change();
    };
    window.addEventListener("storage", storage);
    const timer = setInterval(check, 15000);
    void check();
    window.addEventListener("pagehide", reset);
    window.addEventListener("hashchange", change);
    window.addEventListener("pageshow", check);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("storage", storage);
      controller?.abort();
      clearInterval(timer);
      window.removeEventListener("pagehide", reset);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("hashchange", change);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [url, refresh]);

  function close() {
    setEditing(null);
    requestAnimationFrame(() => focus.current?.focus({ preventScroll: true }));
  }
  async function send(cmd: GuestAction) {
    if (pending.current) return "Wait for your previous response.";
    pending.current = true;
    const at = ++generation.current;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "X-Proposal-Token": location.hash.slice(1), "Content-Type": "application/json" },
        body: JSON.stringify(cmd),
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(16000),
      });
      const data = await response.json();
      if (at !== generation.current) return "Reopen this invitation.";
      if (!response.ok) {
        if (data.view) {
          if (data.view.browser !== actor.current) {
            setEditing(null);
            setReceipt("");
          }
          setView(data.view);
          tag.current = "";
        }
        if ([401, 403, 404, 410].includes(response.status)) {
          setView(null);
          setEditing(null);
          setError(data.error);
          tag.current = "";
        }
        return data.error || "Review your answer before retrying.";
      }
      tag.current = response.headers.get("etag") || "";
      setView(data);
      setReceipt(cmd.action === "withdraw" ? "Response withdrawn" : "Sent to organizer");
      setError("");
      close();
    } catch {
      return "No confirmation yet. Keep this window open and try again.";
    } finally {
      pending.current = false;
    }
  }
  if (!view || (!online && !editing))
    return (
      <main className="mx-auto max-w-lg px-5 py-12">
        <Brand linked={false} />
        <h1 className="display-heading mt-8 text-3xl" role="status">
          {!online ? "Reconnect to open this invitation" : error || "Opening your invitation…"}
        </h1>
        {error && (
          <button type="button" className={btn.secondary + " mt-5"} onClick={() => setRefresh((n) => n + 1)}>
            Check again
          </button>
        )}
      </main>
    );
  const stopped = availability(view);
  const action = stopped || (view.mine?.needsReview ? "Review my response" : view.mine ? "Edit my response" : "Respond");
  return (
    <main>
      <Invitation
        p={view.proposal}
        action={action}
        replying={!!editing}
        respond={
          stopped
            ? undefined
            : (context) => {
                focus.current = document.activeElement as HTMLElement;
                setEditing({ context });
                setReceipt("");
              }
        }
        notice={
          <div role="status" className="mt-3 font-semibold">
            {error && <p>{error}</p>}
            {receipt && <p>{receipt}</p>}
            {view.mine && (
              <p>
                {view.mine.needsReview ? "The plan changed. Please reconfirm." : "Your response"} ·{" "}
                {answers[view.mine.answer.status]}
              </p>
            )}
            <p className="text-sm font-normal text-muted">Proposal {view.revision} · Your reply is private to the organizer.</p>
          </div>
        }
      />
      {editing && <Reply view={view} context={editing.context} online={online} send={send} close={close} />}
    </main>
  );
}
