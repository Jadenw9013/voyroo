"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTrip } from "@/client/store";
import { defaultProposalSettings, type ProposalSettings } from "@/domain/pitch";
import type { OwnerView } from "@/domain/proposal";
import { isZone, wallTimeIssue } from "@/domain/time";
import { btn, field } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";
import { Icon } from "@/ui/Icon";
import { EditProposal } from "./EditProposal";
import { ResponseCenter, type OwnerCommand } from "./ResponseCenter";
import { CopyAction } from "./CopyAction";
import { Invitation } from "./Invitation";
import { invitationText } from "./responses";

type Step = "loading" | "edit" | "review" | "responses" | "published";
const actionNames = {
  revoke: "Revoke proposal",
  rotate: "Replace group link",
  close: "Close responses",
  reopen: "Reopen responses",
};
export function Organizer({ onClose, back }: { onClose: () => void; back?: () => void }) {
  const { trip, tripId, version, passcodeAccess, online, queued, held, refresh } = useTrip();
  const url = "/api/t/" + tripId + "/proposal";
  const [step, setStep] = useState<Step>("loading");
  const [view, setView] = useState<OwnerView>();
  const [settings, setSettings] = useState<ProposalSettings>(() => defaultProposalSettings(trip));
  const [sourceRefresh, setSourceRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState(true);
  const [error, setError] = useState("");
  const [check, setCheck] = useState<keyof typeof actionNames | null>(null);
  const [reviewVersion, setReviewVersion] = useState(-1);
  const [reload, setReload] = useState(0);
  const pending = useRef(false);
  const last = useRef<{ body: string; key: string } | null>(null);
  const owner = passcodeAccess === "owner";
  const receive = useCallback(
    async (signal: AbortSignal, initial: boolean, verifyOnly = false) => {
      if (!owner || pending.current) return;
      try {
        const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]), cache: "no-store" });
        const data = await res.json();
        if (signal.aborted || pending.current) return;
        if (!res.ok) {
          if ([401, 403, 404].includes(res.status)) setView(undefined);
          return setError(data.error || "Couldn’t load this proposal.");
        }
        if (verifyOnly) return;
        setView((current) => (!current || data.version >= current.version ? data : current));
        setError("");
        if (initial) setStep(data.proposal ? "responses" : "edit");
      } catch {
        if (!signal.aborted) setError("Reconnect to see the latest responses.");
      }
    },
    [url, owner],
  );
  useEffect(() => {
    const abort = new AbortController();
    void Promise.resolve().then(() => receive(abort.signal, true));
    return () => abort.abort();
  }, [receive, reload]);
  useEffect(() => {
    if (step === "loading") return;
    const abort = new AbortController();
    const update = () => {
      if (!document.hidden) void receive(abort.signal, false, step !== "responses");
    };
    const clear = () => {
      abort.abort();
      setView(undefined);
      onClose();
    };
    const storage = (e: StorageEvent) => {
      if (e.key === "voyroo:logout") clear();
    };
    window.addEventListener("pagehide", clear);
    window.addEventListener("storage", storage);
    const timer = setInterval(update, 15000);
    window.addEventListener("focus", update);
    window.addEventListener("online", update);
    return () => {
      abort.abort();
      clearInterval(timer);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", update);
      window.removeEventListener("online", update);
    };
  }, [receive, step, onClose]);
  const act = async (cmd: OwnerCommand) => {
    if (pending.current || !view) return false;
    pending.current = true;
    setBusy(true);
    setError("");
    const body = JSON.stringify({ ...cmd, version: view.version });
    if (last.current?.body !== body) last.current = { body, key: crypto.randomUUID() };
    try {
      const res = await fetch(url, {
        method: "POST",
        body: JSON.stringify({ ...cmd, key: last.current.key, version: view.version }),
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.view) setView(data.view);
        if (res.status === 409) {
          if (step === "review") setStep("edit");
          void refresh();
        }
        if ([401, 403, 404].includes(res.status)) setView(undefined);
        setError(data.error || "Check the latest details and try again.");
        return false;
      }
      if (cmd.action === "preview") {
        setReviewVersion(cmd.tripVersion);
        setStep("review");
      }
      if (cmd.action === "publish") setStep("responses");
      setCheck(null);
      setView(data);
      last.current = null;
      return true;
    } catch {
      setError("No confirmation received. Your changes are still here. Try again.");
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  function edit() {
    const saved = view?.settings;
    const current = defaultProposalSettings(trip);
    const ids = new Set(current.stops.map((s) => s.id));
    setSettings(
      saved
        ? {
            ...saved,
            stops: saved.stops.filter((s) => ids.has(s.id)),
            highlightIds: saved.highlightIds.filter((id) => ids.has(id)),
            optionalIds: saved.optionalIds.filter((id) => ids.has(id)),
            ...(saved.inferredPto && { ptoDays: current.ptoDays }),
          }
        : current,
    );
    setStep("edit");
    setError("");
  }
  function preview() {
    const d = settings.deadline;
    if (d && (!d.tz || !isZone(d.tz) || !d.time || wallTimeIssue(d, d.tz)))
      return setError("Check the local deadline, time zone and clock change.");
    void act({ action: "preview", settings, tripVersion: version });
  }
  const path = view?.path ? window.location.origin + view.path : "";
  const paused = !online || !!queued || !!held.length;
  const published = step === "published";
  const title =
    step === "responses"
      ? "Group responses"
      : step === "review"
        ? "Review invitation"
        : published
          ? "Published proposal"
          : "Ask for responses";
  const returnToCenter = () => {
    setStep("responses");
    setError("");
  };
  const prior = step === "review" ? () => setStep("edit") : view?.proposal && step !== "responses" ? returnToCenter : back;
  return (
    <Sheet
      key={step}
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      spacious={step === "edit" || ((step === "review" || published) && !phone)}
      wide
      headerAction={
        prior && (
          <button type="button" className={btn.quiet} disabled={busy} onClick={prior}>
            Back
          </button>
        )
      }
      footer={
        (error || busy || !online || (owner && view && (step === "edit" || step === "review"))) && (
          <div className="space-y-2">
            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
            {!online && <p role="status">Connect to the internet to manage responses.</p>}
            {view && owner && ["edit", "review"].includes(step) && (
              <>
                {online && paused && <p>Save pending changes before reviewing the invitation.</p>}
                {step === "edit" ? (
                  <button type="button" className={btn.primary + " w-full"} disabled={busy || paused} onClick={preview}>
                    {busy ? "Preparing…" : "Preview invitation"}
                  </button>
                ) : reviewVersion !== version ? (
                  <button type="button" className={btn.secondary + " w-full"} onClick={preview}>
                    Trip changed · Refresh preview
                  </button>
                ) : (
                  <button
                    type="button"
                    className={btn.primary + " w-full"}
                    disabled={busy || paused || !view.writesEnabled}
                    onClick={() => void act({ action: "publish", settings, tripVersion: reviewVersion })}
                  >
                    {busy ? "Publishing…" : view.path ? "Publish update" : "Publish proposal"}
                  </button>
                )}
              </>
            )}
            {busy && step === "responses" && <p role="status">Saving…</p>}
          </div>
        )
      }
    >
      {!owner ? (
        <div className="space-y-4">
          <h3 className="display-heading text-2xl">Only the organizer can collect replies</h3>
          <p>
            Sign in with the Google account that created this trip. If you just created it as a guest, sign in on this device
            within 30 days to verify ownership.
          </p>
          <p>An older trip with no verified organizer can still share a read-only guide.</p>
          <a className={btn.primary} href={"/api/auth/google?returnTo=" + encodeURIComponent("/t/" + tripId + "/plan")}>
            Continue with Google
          </a>
        </div>
      ) : !view ? (
        <p role="status">
          {error ? (
            <button type="button" className={btn.secondary} onClick={() => setReload((n) => n + 1)}>
              Try again
            </button>
          ) : (
            "Loading proposal…"
          )}
        </p>
      ) : (
        <div className="space-y-5 wrap-anywhere">
          {!view.writesEnabled && <p role="status">Saving replies and publishing are paused. You can still review or revoke.</p>}
          {step === "edit" && (
            <>
              {view.settings && (
                <div className="flex flex-wrap items-center gap-3 border-b border-line pb-3">
                  <p>Recheck the route and any new stops. Existing public labels stay as you last approved them.</p>
                  <button
                    type="button"
                    className={btn.secondary}
                    onClick={() => {
                      const current = defaultProposalSettings(trip);
                      setSourceRefresh((n) => n + 1);
                      setSettings({
                        ...settings,
                        route: current.route,
                        stops: current.stops,
                        optionalIds: current.optionalIds,
                        highlightIds: current.highlightIds,
                        ptoDays: current.ptoDays,
                        inferredPto: current.inferredPto,
                      });
                    }}
                  >
                    Refresh stops from trip
                  </button>
                </div>
              )}
              <EditProposal key={sourceRefresh} settings={settings} change={setSettings} />
            </>
          )}
          {(step === "review" || published) && (
            <>
              <div className="space-y-3 border-b border-line pb-3 print:hidden">
                {step === "review" && (
                  <p>
                    <strong>Anyone with the proposal link</strong> can read this version and reply privately. Check every detail
                    before publishing.
                  </p>
                )}
                {!!view.changes?.length && <p className="font-bold text-accent">{view.changes.join(" · ")}</p>}
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className={phone ? btn.primary : btn.quiet}
                    aria-pressed={phone}
                    onClick={() => setPhone(true)}
                  >
                    Phone preview
                  </button>
                  <button
                    type="button"
                    className={!phone ? btn.primary : btn.quiet}
                    aria-pressed={!phone}
                    onClick={() => setPhone(false)}
                  >
                    Full width
                  </button>
                </div>
              </div>
              <div className={"mx-auto bg-canvas " + (phone ? "max-w-[390px]" : "")}>
                <Invitation p={(published ? view.proposal : view.preview)!} preview />
              </div>
            </>
          )}
          {step === "responses" && view.proposal && (
            <>
              <section className="space-y-3">
                <p className="font-semibold text-accent">
                  Revision {view.revision} · Responses {view.status}
                </p>
                <h3 className="display-heading text-3xl">{view.proposal.title}</h3>
                {path && (
                  <>
                    <label className="block">
                      Anyone with this link can read the approved version.
                      <input
                        aria-label="Proposal link"
                        className={field + " mt-2"}
                        readOnly
                        value={path}
                        onFocus={(e) => e.target.select()}
                      />
                    </label>
                    <div className="flex flex-wrap items-start gap-2" key={path}>
                      <CopyAction label="Copy link" primary text={path} />
                      <CopyAction label="Share invitation" native text={invitationText(view.proposal.title, path, false)} />
                      <CopyAction label="Copy message" text={invitationText(view.proposal.title, path, false)} />
                    </div>
                  </>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btn.secondary} onClick={edit}>
                    {path ? "Edit proposal" : "Create new link"}
                  </button>
                  {path && (
                    <button type="button" className={btn.quiet} onClick={() => setStep("published")}>
                      View published version
                    </button>
                  )}
                </div>
                {path && (
                  <details className="border-y border-line">
                    <summary className="min-h-12 cursor-pointer py-3 font-semibold">Manage access</summary>
                    <p>
                      Closing keeps the invitation readable. Replacing the link also replaces all personal links. Revoking stops
                      all future access. Screenshots and downloaded copies cannot be recalled.
                    </p>
                    <div className="flex flex-wrap gap-2 py-3">
                      {(["close", "reopen", "rotate", "revoke"] as const)
                        .filter((k) =>
                          k === "close" ? view.status === "open" : k === "reopen" ? view.status === "closed" : true,
                        )
                        .map((k) => (
                          <button
                            type="button"
                            key={k}
                            disabled={busy}
                            className={k === "revoke" ? btn.danger : btn.secondary}
                            onClick={() => setCheck(k)}
                          >
                            {actionNames[k]}
                          </button>
                        ))}
                    </div>
                    {check && (
                      <div className="flex flex-wrap gap-2 pb-2">
                        <button type="button" className={btn.primary} disabled={busy} onClick={() => void act({ action: check })}>
                          Confirm · {actionNames[check]}
                        </button>
                        <button type="button" className={btn.quiet} onClick={() => setCheck(null)}>
                          Cancel
                        </button>
                      </div>
                    )}
                  </details>
                )}
              </section>
              <ResponseCenter view={view} busy={busy} act={act} />
              <button type="button" className={btn.quiet} onClick={() => void receive(new AbortController().signal, false)}>
                <Icon name="clock" />
                Refresh responses
              </button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
