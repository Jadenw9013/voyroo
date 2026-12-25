"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cleanPlannerJSON } from "@/domain/plannerInput";
import { daysBetween, formatDay, isDate, isZone } from "@/domain/time";
import { cleanPlan, factId, IMPORT_LIMIT, IMPORT_ROWS, PLAN_EXAMPLE, reviewPlan, type ImportReview, type ReviewRow } from "@/domain/planImport";
import { readItineraryDraft, splitSource, type ItineraryDraft } from "@/domain/planImportDraft";
import { detailDiff, importOps, mergeRows, overlapWarnings, ReviewedPlanSchema, reviewedValues, rowDiff, rowProblem, splitRow } from "@/domain/planImportReview";
import { FirstName, type Op } from "@/domain/schema";
import type { Trip } from "@/domain/types";
import type { ApplyOutcome } from "@/client/store";
import { btn, field, label } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";
import { ImportRow } from "./ReviewRow";
import "./review.css";

type Props = {
  onClose: () => void; initialName: string; accountId?: string; initialSource?: string; trip?: Trip;
  focusDates?: string[]; apply?: (ops: Op[], opts: { message: string; confirmed?: boolean }) => Promise<ApplyOutcome>;
};

const sections = ["Schedule", "Costs", "Preparation", "Ideas"] as const;
const guestKey = "trip:itinerary:guest";
const handoffKey = "trip:itinerary:sign-in";
const cloud = "/api/planner/itinerary";
const dateNow = () => new Date().toISOString().slice(0, 10);

function localRead(key: string) {
  try { return readItineraryDraft(localStorage.getItem(key)); } catch { return null; }
}
function localSave(key: string, draft: ItineraryDraft) {
  try { localStorage.setItem(key, cleanPlannerJSON(draft)); return true; } catch { return false; }
}

function initialDraft(key: string, { accountId, initialSource, initialName, trip }: Props) {
  const handoff = accountId && !trip ? localRead(handoffKey) : null;
  const cached = handoff || localRead(key);
  if (cached && (!initialSource || cached.source === initialSource)) return { ...cached, name: initialName || cached.name };
  return { id: crypto.randomUUID(), version: 1 as const, updated: Date.now(), source: cleanPlan(initialSource || ""), name: initialName, review: null, anchor: trip?.startDate || dateNow() };
}
function factsProblem(review: ImportReview, name: string) {
  const { name: title, destination, startDate, endDate, tz, currency, homeCurrency } = review.facts;
  if (!FirstName.safeParse(name).success) return "Enter your first name to create this trip.";
  if (!title.trim() || !destination.trim()) return "Add a trip name and destination in Trip details.";
  if (!isDate(startDate) || !isDate(endDate) || endDate < startDate || daysBetween(startDate, endDate) > 365) return "Check trip dates. Trips can be up to one year long.";
  if (!tz || !isZone(tz)) return "Confirm the destination time zone in Trip details.";
  if (![currency, homeCurrency].every(c => c && /^[A-Z]{3}$/.test(c))) return "Check the local and home currencies in Trip details.";
  return "";
}

export function ImportItinerary(props: Props) {
  const { accountId, initialName, trip, onClose, apply } = props;
  const storageKey = "trip:itinerary:" + (trip ? trip.id + ":" + initialName : accountId || "guest");
  const [draft, setDraft] = useState<ItineraryDraft>(() => initialDraft(storageKey, props));
  const [synced, setSynced] = useState<number | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ id: string; passcode?: string } | null>(null);
  const [active, setActive] = useState<ReviewRow["category"] | "All">("All");
  const [issueIndex, setIssueIndex] = useState(-1);
  const remainder = draft.remainder || "";
  const [submitted, setSubmitted] = useState(false);
  const saving = useRef(false);
  const edited = useRef(false);
  const title = trip ? "Paste a travel plan" : "Paste an itinerary";
  const { review, source, name, anchor } = draft;
  function update(changes: Partial<ItineraryDraft>) {
    edited.current = true; setError(""); setSubmitted(false);
    setDraft(old => ({ ...old, ...changes, updated: Math.max(Date.now(), old.updated + 1) }));
  }
  const updateReview = (changes: Partial<ImportReview>) => review && update({ review: { ...review, ...changes } });
  useEffect(() => {
    if (!accountId || trip || props.initialSource) return;
    const controller = new AbortController();
    fetch(cloud, { cache: "no-store", signal: controller.signal }).then(r => r.ok ? r.json() : null).then(value => {
      const saved = readItineraryDraft(JSON.stringify(value?.draft || null));
      if (saved && !edited.current && !controller.signal.aborted) {
        setDraft(local => !local.source || local.id === saved.id && local.updated < saved.updated ? saved : local);
        setSynced(saved.updated);
      }
    }).catch(() => { /* Local editing is independent of the connection. */ });
    return () => controller.abort();
  }, [accountId, trip, props.initialSource]);
  useEffect(() => {
    if (!draft.source || created || submitted) return;
    const ok = localSave(storageKey, draft);
    // Keep the draft on each change, including Back and navigating to sign in.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaveFailed(!ok);
    if (ok && accountId && !trip && localRead(handoffKey)?.id === draft.id) {
      try { localStorage.removeItem(handoffKey); if (localRead(guestKey)?.id === draft.id) localStorage.removeItem(guestKey); } catch { /* Already copied to the signed-in key. */ }
    }
  }, [storageKey, draft, created, submitted, accountId, trip]);

  const preview = useMemo(() => review || reviewPlan(source, trip || { startDate: isDate(anchor) ? anchor : dateNow(), items: [] }), [review, source, trip, anchor]);
  const rows = review?.rows || [];
  const selected = rows.filter(row => row.selected);
  const assessments = useMemo(() => {
    if (!review) return [];
    const overlaps = overlapWarnings(review.rows, review.facts.tz, trip);
    return review.rows.map(row => {
      const problem = rowProblem(row, review.facts);
      const diff = trip ? rowDiff(row, trip) : [];
      const booked = !!row.match && trip?.items.find(i => i.id === row.match)?.booking?.state === "booked";
      const warning = row.selected && (overlaps.get(row) || row.warning) || undefined;
      return { problem, warning, diff, booked };
    });
  }, [review, trip]);
  const issues = assessments.flatMap((a, index) => a.problem || a.warning || a.diff.length && !rows[index].selected ? [index] : []);
  const invalid = assessments.filter(a => a.problem).length;
  const details = trip ? detailDiff(preview, trip) : [];
  const chosen = details.filter(d => d.selected);
  const changeCount = selected.length + chosen.length;
  const detailsError = review && !trip ? factsProblem(review, name) : chosen.some(d => d.invalid) ? "Check the selected trip details or keep the saved values." : "";
  const blocked = !!invalid || !!detailsError || !!review?.overflow || !changeCount || selected.length > IMPORT_ROWS;
  const updates = selected.filter(r => r.match).length;
  const count = (n: number, noun: string) => n + " " + noun + (n === 1 ? "" : "s");
  const days = isDate(preview.facts.startDate) && isDate(preview.facts.endDate) ? daysBetween(preview.facts.startDate, preview.facts.endDate) + 1 : 0;
  const sectionsInUse = sections.filter(name => rows.some(row => row.category === name));
  const ordered = rows.map((row, index) => ({ row, index })).filter(({ row }) => active === "All" || active === row.category).sort((a,b) => sections.indexOf(a.row.category) - sections.indexOf(b.row.category) || a.row.date.localeCompare(b.row.date));
  const tooLarge = source.length > IMPORT_LIMIT || !!preview.overflow;
  const split = tooLarge ? splitSource(source) : [];

  async function saveDraft() {
    if (saving.current) return;
    const local = localSave(storageKey, draft);
    setSaveFailed(!local); setError("");
    if (!accountId || trip || tooLarge) {
      if (local) onClose();
      return;
    }
    saving.current = true; setBusy(true);
    try {
      const response = await fetch(cloud, { method: "POST", headers: { "content-type": "application/json" }, body: cleanPlannerJSON({ draft }) });
      if (!response.ok) throw new Error((await response.json()).error);
      setSynced(draft.updated);
    } catch (error) { setError(error instanceof Error && !(error instanceof TypeError) ? error.message : "Couldn’t sync. Reconnect and choose Save draft to retry."); }
    finally { setBusy(false); saving.current = false; }
  }

  function complete(createdId?: string, clear = false) {
    setSubmitted(true);
    try {
      const target = createdId ? "trip:itinerary:" + createdId + ":" + name : storageKey;
      if (remainder && !clear) {
        const next = { ...draft, id: crypto.randomUUID(), source: remainder, review: null, remainder: undefined };
        if (!localSave(target, next)) { setSaveFailed(true); return; }
      }
      if ((!remainder || clear || target !== storageKey) && localRead(storageKey)?.id === draft.id) localStorage.removeItem(storageKey);
    } catch { /* The saved trip is authoritative. */ }
    if (accountId && !trip) void fetch(cloud + "?id=" + draft.id, { method: "DELETE", keepalive: true }).catch(() => {});
  }
  async function save() {
    if (!review || saving.current || blocked) return;
    saving.current = true; setBusy(true); setError("");
    try {
      if (trip && apply) {
        const ops = importOps(review, trip, name);
        if (!ops.length) { setError("Everything here already matches this trip."); return; }
        if (ops.length > IMPORT_ROWS || new TextEncoder().encode(JSON.stringify(ops)).length > 315 * 1024) throw new Error("This change is too large. Exclude some rows or split the paste.");
        const result = await apply(JSON.parse(cleanPlannerJSON(ops)), { message: "Imported " + count(changeCount, "change"), ...(selected.some(r => r.approved) && { confirmed: true }) });
        if (!result.ok) throw new Error(result.error);
        complete(); onClose();
      } else {
        const checked = ReviewedPlanSchema.safeParse(reviewedValues(review));
        if (!checked.success) throw new Error("Review " + checked.error.issues[0].path.join(" ") + ". " + checked.error.issues[0].message);
        const historyKey = storageKey + ":created:" + factId(source);
        let id = draft.id;
        try { id = localStorage.getItem(historyKey) || id; } catch { /* Draft id still protects retries. */ }
        const response = await fetch("/api/planner/create", { method: "POST", headers: { "content-type": "application/json" }, body: cleanPlannerJSON({ id, reviewed: checked.data, travelerName: name, homeTz: Intl.DateTimeFormat().resolvedOptions().timeZone }) });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "The trip could not be saved. Please try again.");
        try { localStorage.setItem(historyKey, id); } catch { /* The server has the saved trip. */ }
        complete(body.id); setCreated(body);
      }
    } catch (failure) {
      setError(failure instanceof TypeError ? "No connection. Keep editing here and retry when you’re online." : failure instanceof Error ? failure.message : "Save failed. Your review is still here.");
    } finally { saving.current = false; setBusy(false); }
  }
  function jump() {
    const next = issues.find(index => index > issueIndex) ?? issues[0];
    setActive("All"); setIssueIndex(next);
    requestAnimationFrame(() => { const target = document.getElementById("review-item-" + next); target?.focus(); target?.scrollIntoView({ block: "center" }); });
  }
  function begin() {
    const first = preview.rows.find(row => row.selected);
    setActive(preview.rows.length > 5 && first ? first.category : "All");
    update({ review: preview });
    const jumpTo = preview.rows.findIndex(row => props.focusDates?.includes(row.date) && !row.task && !row.cost);
    requestAnimationFrame(() => document.getElementById(jumpTo < 0 ? "review-start" : "review-item-" + jumpTo)?.focus());
  }
  function patch(index: number, changes: Partial<ReviewRow>) {
    const next = { ...rows[index], ...changes };
    if (next.match && changes.approved === undefined && assessments[index].booked) { next.approved = false; next.selected = false; }
    if (next.warning && !changes.selected && Object.keys(changes).some(key => ["date","title","tz","endTz","cost"].includes(key))) next.warning = undefined;
    if (!next.task && !next.cost) next.category = next.date ? "Schedule" : "Ideas";
    updateReview({ rows: rows.map((row, i) => i === index ? next : row) });
  }
  const footer = !created && <div className="flex min-w-0 flex-col gap-2">
    {(error || saveFailed || detailsError || invalid > 0) && <p role="alert" className="text-sm font-semibold text-danger">{error || (saveFailed ? "Device storage unavailable. Keep this tab open." : detailsError || (invalid === 1 ? "1 entry" : invalid + " entries") + " to correct or exclude.")}</p>}
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <button type="button" className={btn.quiet} disabled={!source.trim() || busy} onClick={() => void saveDraft()}>Save draft</button>
      {!review ? <button type="button" disabled={busy || tooLarge || (!preview.rows.length && !details.length)} className={btn.primary} onClick={begin}>{!preview.rows.length && details.length ? "Review trip details" : "Review " + preview.rows.length + " items"}</button>
        : <button type="button" disabled={busy || blocked} onClick={() => void save()} className={btn.primary}>{busy ? "Saving…" : trip ? updates || chosen.length ? "Apply " + count(changeCount, "change") : `Add ${selected.length} items to trip` : "Create trip"}</button>}
    </div>
    <p role="status" className="text-sm text-muted">{source && !saveFailed ? synced === draft.updated ? "Synced" : "Saved on this device" : "No reservation will be made."}{review && " · " + [selected.length - updates + " new", updates > 0 && count(updates, "change"), chosen.length > 0 && count(chosen.length, "trip detail"), rows.length > selected.length && (rows.length - selected.length) + " skipped"].filter(Boolean).join(" · ")}</p>
  </div>;

  return <Sheet open onClose={() => { if (!saving.current) onClose(); }} title={title} wide footer={footer}>
    {created ? <div className="flex flex-col gap-4" role="status">
      <h3 className="display-heading text-3xl">{review?.facts.name}</h3>
      <p>Saved to your trips. Nothing has been booked.</p>
      {created.passcode && <label className={label}>Group invite passcode<input className={field} readOnly value={created.passcode} onFocus={e => e.target.select()} /></label>}
      {remainder && <p>Open the trip and choose Paste a travel plan to review your next section.</p>}
      <a href={"/t/" + created.id + "/plan"} className={btn.primary}>Open your trip</a>
    </div> : <fieldset disabled={busy} className="review-workspace">
      {!review ? <>
        {!!props.focusDates?.length && <p className="font-bold text-accent">Recovered from your source · {props.focusDates.join(" · ")}</p>}
        <p className="text-base text-muted">Paste a conversation, day list or table. Voyroo reads it on this device, even offline. You choose what to add.</p>
        <label className={label}>Your travel plan<textarea data-autofocus rows={9} className={field + " resize-y"} value={source} onChange={e => update({ source: cleanPlan(e.target.value) })} placeholder={PLAN_EXAMPLE} /></label>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
          <span>{source.length.toLocaleString("en-US")} / 60,000 characters</span>
          <button type="button" className={btn.quiet} onClick={() => update({ source: PLAN_EXAMPLE })}>Use example</button>
        </div>
        {remainder && <p role="status">{remainder.length.toLocaleString("en-US")} characters kept for the next section.</p>}
        {tooLarge && <div className="flex flex-col gap-2">
          <p role="alert" className="text-danger">{preview.overflow || "Up to 60,000 characters and 200 rows at once."} Your full text is still here.</p>
          {split.length > 1 && <button type="button" className={btn.secondary} onClick={() => { const part = { ...draft, source: split[0], remainder: split.slice(1).join("") + remainder, review: null }; if (localSave(storageKey, part)) { update(part); } else setError("Save a copy of the text before splitting. Device storage is full."); }}>Review first section · keep the rest</button>}
        </div>}
        {!trip && /(?:^|\n)\s*(?:day\s+\d|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\s*[:\n–—-]/i.test(source) && <label className={label}>First day for undated headings<input className={field} type="date" value={anchor} onChange={e => update({ anchor: e.target.value })} /></label>}
        <details><summary>Dates and booking details</summary><p>Use a day number, weekday or YYYY-MM-DD above a list. “Ideas” starts an unscheduled list. An explicit reservation can include | end: day 4 11:00 | booked | confirmation: ABC123. Enter separate zones with | tz: Asia/Tokyo | end tz: America/Los_Angeles.</p></details>
        {source && <button type="button" className={btn.quiet} onClick={() => { complete(undefined, true); update({ id: crypto.randomUUID(), source: "", remainder: undefined, review: null }); }}>Clear paste</button>}
      </> : <>
        <div id="review-start" tabIndex={-1} className="flex flex-col gap-2">
          <h3 className="display-heading text-2xl text-balance">{[days > 0 && count(days, "day"), ...(["stay","flight","train"] as const).map(k => { const n = selected.filter(row => !row.cost && !row.task && (row.kind === k || row.extra?.journey?.mode === k)).length; return n > 0 && count(n, k); })].filter(Boolean).join(" · ") || "Your review"}</h3>
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-bold">{issues.length ? count(issues.length, "detail") + " to review" : "No issues flagged"}</span>{issues.length > 0 && <button className={btn.secondary} type="button" onClick={jump}>Next issue</button>}<button className={btn.quiet} type="button" onClick={() => update({ review: null })}>Edit pasted text</button></div>
        </div>
        {!trip && !accountId && <a className="inline-flex min-h-11 items-center font-bold text-accent underline" onClick={e => { if (!localSave(handoffKey, draft)) { e.preventDefault(); setError("Save a local copy before signing in. Device storage is full."); } }} href="/api/auth/google?returnTo=%2F%3Fnew%3D1%26itinerary%3D1">Sign in first to collect responses</a>}
        {!trip && !initialName && <label className={label}>Your first name<input className={field} autoComplete="given-name" value={name} onChange={e => update({ name: e.target.value })} /></label>}
        {details.length > 0 && <fieldset className="border-y border-line py-3">
          <legend className="text-lg font-bold">Changes to trip details</legend>
          <p className="mb-2 text-muted">Keep your current details or select each change you want to apply.</p>
          {details.map(d => <label key={d.key} className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
            <input type="checkbox" aria-label={"Update " + d.label.toLowerCase()} className="mt-1 shrink-0" checked={d.selected}
              onChange={e => updateReview({ approvedDetails: details.filter(v => v.key === d.key ? e.target.checked : v.selected).map(v => v.token) })}/>
            <span className="min-w-0"><strong>{d.label}</strong>
              <span className="block text-muted">Current · {d.before}</span>
              <span className="block">Proposed · {d.after}</span>
            </span>
          </label>)}
        </fieldset>}
        <details open={!trip && !!factsProblem(review, "Traveler")}><summary>Trip details{review.facts.name && " · " + review.facts.name}</summary>
          <div className="review-editor">
            {!trip && <div className="review-pair">
              {(["name","destination","startDate","endDate","tz","currency","homeCurrency"] as const).map((key,i) => <label className={label} key={key}>{["Trip name","Destination","Start date","End date","Time zone","Local currency","Home currency"][i]}<input autoCapitalize="none" type={key.endsWith("Date") ? "date" : "text"} className={field} value={review.facts[key] ?? ""} onChange={e => updateReview({ facts: { ...review.facts, [key]: /currency/i.test(key) ? e.target.value.toUpperCase() : e.target.value } })} /></label>)}
            </div>}
            <div className="review-pair">
              {(["plannedCount","ptoDays"] as const).map(key => <label key={key} className={label}>{key === "plannedCount" ? "Planned travelers" : "Weekdays off"}<input className={field} type="number" min={key === "plannedCount" ? 1 : 0} value={review.facts[key] ?? ""} onChange={e => updateReview({ facts: { ...review.facts, [key]: e.target.value ? Number(e.target.value) : undefined } })} /></label>)}
            </div>
            {review.facts.route && <p>{review.facts.route.join(" → ")}</p>}
            {review.facts.planningFx?.map(r => <p key={r.from+r.to+r.on}>1 {r.from} = {r.rate} {r.to} · {r.on}</p>)}
            {review.facts.exclusions && <p>Excluded · {review.facts.exclusions}</p>}
            <p className="text-muted">Planned group size only. Nobody will be added or invited.</p>
          </div>
        </details>
        {review.context.length > 0 && <details><summary>Headings and notes · {review.context.length}</summary>{review.context.map((line, i) => <p key={i} className="my-2 text-muted">{line.line} · {line.kind} · {line.excerpt}</p>)}</details>}
        {sectionsInUse.length > 1 && <nav className="flex flex-wrap gap-2" aria-label="Review sections">{(["All", ...sectionsInUse] as const).map(s => <button key={s} type="button" aria-pressed={active === s} onClick={() => setActive(s)} className={active === s ? btn.primary : btn.secondary}>{s} {s === "All" ? rows.length : rows.filter(r => r.category === s).length}</button>)}</nav>}
        <div>{ordered.map(({ row, index }, position) => {
          const group = (r: ReviewRow) => [r.category, r.date && isDate(r.date) && formatDay(r.date), r.extra?.city].filter(Boolean).join(" · ");
          const a = assessments[index], next = rows[index + 1];
          return <div key={index}>{(!position || group(ordered[position - 1].row) !== group(row)) && <h3 className="review-group">{group(row)}</h3>}
            <ImportRow index={index} row={row} diff={a.diff} booked={a.booked} problem={a.problem} warning={a.warning} expanded={rows.length <= 4} patch={changes => patch(index,changes)}
              canSplit={!row.match && !row.duplicate && rows.length < IMPORT_ROWS} canMerge={!!next && !row.match && !row.cost && !next.match && row.category === next.category && next.date === row.date}
              split={() => updateReview({ rows: splitRow(rows,index) })} merge={() => updateReview({ rows: mergeRows(rows,index) })} />
          </div>;
        })}</div>
      </>}
    </fieldset>}
  </Sheet>;
}
