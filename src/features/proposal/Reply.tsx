"use client";

import { useRef, useState } from "react";
import { questionLabels, type Proposal } from "@/domain/pitch";
import type { FeedbackContext, GuestAction, GuestView, ProposalAnswer } from "@/domain/proposal";
import { formatDay, tripDates } from "@/domain/time";
import { Sheet } from "@/ui/Sheet";
import { btn, field, label } from "@/ui/kit";
import { Icon } from "@/ui/Icon";
import { optionalActivities } from "@/domain/proposalOptions";
import { personalEstimate, priceText } from "./story";

export const answers = { in: "I’m in", maybe: "Maybe", out: "Can’t make it" };
function contextTitle(p: Proposal, c?: FeedbackContext) {
  if (!c) return;
  if (c.kind === "day") return c.id >= p.startDate && c.id <= p.endDate ? formatDay(c.id) : undefined;
  if (c.kind === "item") return p.stops.find((s) => s.id === c.id)?.title;
  return p.budget?.flatMap((b) => b.lines).find((l) => l.id === c.id)?.title;
}
export function availability(view: GuestView) {
  if (view.inviteTaken) return "This invitation is in use. Ask the organizer for a new personal link.";
  if (view.status === "expired") return "The reply deadline has passed.";
  if (view.status === "closed") return "Responses are closed.";
  if (!view.writesEnabled) return "Saving responses is paused.";
  return "";
}

export function Reply({
  view,
  context,
  close,
  send,
  online,
}: {
  view: GuestView;
  context?: FeedbackContext;
  close: () => void;
  online: boolean;
  send: (cmd: GuestAction) => Promise<string | undefined>;
}) {
  const [base, setBase] = useState(view);
  const [draft, setDraft] = useState<Partial<ProposalAnswer>>(() => ({ ...view.mine?.answer, ...(context && { context }) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [withdraw, setWithdraw] = useState(false);
  const last = useRef<{ body: string; key: string } | null>(null);
  const p = view.proposal;
  const stale = base.revision !== view.revision || base.editVersion !== view.editVersion;
  const unavailable = availability(view);
  const subject = contextTitle(p, draft.context);
  const optional = p.questions.includes("shoot") ? optionalActivities(p) : [];
  const projected = personalEstimate(p, draft.activities);
  const patch = (update: Partial<ProposalAnswer>) => {
    setDraft({ ...draft, ...update });
    setError("");
  };
  async function submit() {
    if (busy || !online || stale || unavailable) return;
    if (!withdraw && (!draft.name?.trim() || !draft.status)) {
      setError("Choose an answer and enter a display name.");
      return;
    }
    const answer: ProposalAnswer = { name: draft.name?.trim() || "", status: draft.status! };
    if (answer.status !== "out")
      for (const q of p.questions) {
        if (q === "shoot" && optional.length) {
          const choices = Object.fromEntries(
            optional.flatMap(({ id }) => {
              const value = draft.activities?.[id];
              return value ? [[id, value] as const] : [];
            }),
          );
          if (Object.keys(choices).length) answer.activities = choices;
          else if (draft.shoot) answer.shoot = draft.shoot;
          continue;
        }
        const text = draft[q]?.trim();
        if (text) answer[q] = text;
      }
    if (answer.note && subject) answer.context = draft.context;
    const identity = { browser: base.browser, revision: base.revision, version: base.editVersion };
    const body = JSON.stringify({ withdraw, answer, ...identity });
    if (last.current?.body !== body) last.current = { body, key: crypto.randomUUID() };
    const key = last.current.key;
    setBusy(true);
    setError("");
    try {
      const result = await send(
        withdraw ? { action: "withdraw", ...identity, key } : { action: "respond", answer, ...identity, key },
      );
      if (result) setError(result);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      open
      onClose={() => {
        if (!busy) close();
      }}
      title="Your response"
    >
      <form
        className="flex flex-col gap-4 wrap-anywhere"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div>
          <p className="font-bold">{p.title}</p>
          <p>{tripDates(p)}</p>
          <p className="mt-2 flex items-start gap-2 text-muted">
            <Icon name="lock" className="mt-0.5 size-5 shrink-0" />
            Only you and the organizer can see your answers. Nothing is booked or posted to the group.
          </p>
        </div>
        {stale && (
          <div role="alert" className="border-l-2 border-todo bg-todo-soft p-3">
            <strong>Review the update before sending</strong>
            <p>
              {base.revision !== view.revision
                ? "The proposal changed. Your draft is still here."
                : "Your answer changed in another tab."}
            </p>
            <p>
              {tripDates(p)} · {p.ptoDays} weekdays off
            </p>
            {p.budget?.map((b) => (
              <p key={b.currency}>{priceText(b)}</p>
            ))}
            {p.caveat && <p>{p.caveat}</p>}
            {view.mine && (
              <p>
                Latest reply · {answers[view.mine.answer.status]} {view.mine.answer.note}
              </p>
            )}
            <button
              type="button"
              className={btn.secondary + " mt-2"}
              onClick={() => {
                setBase(view);
                setWithdraw(false);
                setError("");
              }}
            >
              Review my draft
            </button>
          </div>
        )}
        {withdraw ? (
          <p>
            Withdraw your reply and remove your private answers? The organizer will still see your name and that you withdrew.
          </p>
        ) : (
          <>
            <fieldset className="min-w-0">
              <legend className="mb-2 font-semibold">Can you join?</legend>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(answers) as (keyof typeof answers)[]).map((k) => (
                  <button
                    type="button"
                    key={k}
                    disabled={busy}
                    aria-pressed={draft.status === k}
                    onClick={() => patch({ status: k })}
                    className={(draft.status === k ? btn.primary : btn.secondary) + " grow px-3"}
                  >
                    {draft.status === k && <Icon name="check" className="size-4" />}
                    {answers[k]}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className={label}>
              Display name
              <input
                className={field}
                required
                autoComplete="given-name"
                maxLength={60}
                value={draft.name || ""}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            {draft.status !== "out" && (
              <>
                {p.questions.includes("note") && (
                  <label className={label}>
                    Private question (optional)
                    {draft.context && (
                      <span>
                        {subject ? "About " + subject : "This detail was removed. Your note will be sent as a general question."}
                      </span>
                    )}
                    <textarea
                      className={field}
                      maxLength={600}
                      rows={2}
                      placeholder="Anything you’d like to ask?"
                      value={draft.note || ""}
                      onChange={(e) => patch({ note: e.target.value })}
                    />
                  </label>
                )}
                {draft.context && (
                  <button type="button" className={btn.quiet} onClick={() => patch({ context: undefined })}>
                    Remove topic
                  </button>
                )}
                {p.questions.some((q) => q !== "note") && (
                  <details className="border-y border-line">
                    <summary className="cursor-pointer py-3 font-semibold text-accent">
                      Preferences &amp; availability (optional)
                    </summary>
                    <div className="flex flex-col gap-4 pb-4">
                      {p.questions
                        .filter((q) => q !== "note" && (q !== "shoot" || !optional.length))
                        .map((q) => (
                          <label key={q} className={label}>
                            {questionLabels[q]}
                            {q === "shoot" || q === "training" ? (
                              <select className={field} value={draft[q] || ""} onChange={(e) => patch({ [q]: e.target.value })}>
                                <option value="">No preference</option>
                                <option value="Yes">{q === "training" ? "Yes, all training days" : "Yes"}</option>
                                <option>Maybe</option>
                                <option>No</option>
                              </select>
                            ) : (
                              <input
                                className={field}
                                maxLength={180}
                                value={draft[q] || ""}
                                onChange={(e) => patch({ [q]: e.target.value })}
                                placeholder={
                                  q === "pto"
                                    ? "Waiting on time off"
                                    : q === "sharing"
                                      ? "My own bed, sharing a room is fine"
                                      : "What would work for you?"
                                }
                              />
                            )}
                          </label>
                        ))}
                      {draft.shoot && optional.length > 0 && (
                        <p>Previous group answer · {draft.shoot}. Choose each activity to update it.</p>
                      )}
                      {optional.map(({ id, title, date, supplement }) => (
                        <label key={id} className={label}>
                          Interested in {title}?{date && <span className="block font-normal">{formatDay(date)}</span>}
                          {supplement && <span className="block font-normal text-muted">{supplement}</span>}
                          <select
                            className={field}
                            value={draft.activities?.[id] || ""}
                            onChange={(e) => {
                              const choices = { ...draft.activities };
                              const choice = e.target.value;
                              if (choice === "Yes" || choice === "Maybe" || choice === "No") choices[id] = choice;
                              else delete choices[id];
                              patch({ activities: choices, shoot: undefined });
                            }}
                          >
                            <option value="">No preference</option>
                            <option>Yes</option>
                            <option>Maybe</option>
                            <option>No</option>
                          </select>
                        </label>
                      ))}
                      {optional.length > 0 && projected && (
                        <div className="border-l-2 border-accent pl-3" role="status">
                          <strong>Your estimate · {projected}</strong>
                          <p className="text-muted">
                            Includes priced activities you chose. Shared quotes still depend on attendance.
                          </p>
                        </div>
                      )}
                    </div>
                  </details>
                )}
              </>
            )}
          </>
        )}
        <p className="text-sm text-muted">
          Use this browser and account to edit or withdraw later. If you switch devices or clear cookies, ask the organizer for a
          new invitation.
        </p>
        {!online && <p role="alert">You’re offline. Your draft is here until you close this window. Reconnect to send.</p>}
        {(error || unavailable) && (
          <p role="alert" className="font-semibold text-danger">
            {unavailable || error}
          </p>
        )}
        <button type="submit" disabled={busy || !online || !!unavailable || stale} className={btn.primary}>
          {busy
            ? "Saving…"
            : withdraw
              ? "Confirm withdrawal"
              : error
                ? "Try again"
                : view.mine
                  ? "Update response"
                  : "Send response"}
        </button>
        {view.mine && (
          <button type="button" disabled={busy} className={btn.quiet} onClick={() => setWithdraw(!withdraw)}>
            {withdraw ? "Keep my response" : "Withdraw response"}
          </button>
        )}
      </form>
    </Sheet>
  );
}
