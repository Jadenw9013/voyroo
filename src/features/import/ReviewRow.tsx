"use client";

import { useState } from "react";
import { formatDay, isDate } from "@/domain/time";
import type { ReviewRow } from "@/domain/planImport";
import type { Estimate, ItemKind } from "@/domain/types";
import { btn, field, label } from "@/ui/kit";

type Props = {
  index: number; row: ReviewRow; diff: string[]; booked: boolean; expanded: boolean; problem?: string | null;
  warning?: string; canMerge: boolean; canSplit: boolean;
  patch: (changes: Partial<ReviewRow>) => void; split: () => void; merge: () => void;
};
export function ImportRow({ index, row, diff, booked, expanded, problem, warning, canMerge, canSplit, patch, split, merge }: Props) {
  const [open, setOpen] = useState(expanded);
  const journey = row.extra?.journey;
  const updateCost = (changes: Partial<Estimate>) => patch({ cost: { ...row.cost!, ...changes } });
  const zone = (end: boolean) => <label className={label}>{end ? "Arrival time zone" : row.task ? "Deadline time zone" : "Departure time zone"}
    <input className={field} value={(end ? row.endTz : row.tz) || ""} onChange={e => patch({ [end ? "endTz" : "tz"]: e.target.value || undefined })} placeholder="Area/City" />
  </label>;
  const edit = (key: "title" | "date" | "time" | "endDate" | "endTime" | "confirmation", caption: string, type = "text") => <label className={label}>{caption}
    <input type={type} value={row[key]} className={field} onChange={e => patch({ [key]: e.target.value, ...(key === "date" && !e.target.value && { time: "", endDate: "", endTime: "" }) })} />
  </label>;
  const price = row.cost;
  const status = row.duplicate ? "Matches an earlier item in this paste." : row.match ? diff.length ? "Proposed change" : "Already on this trip." : !row.selected ? "Excluded" : warning || problem ? "Needs review" : "Recognized";
  return <section aria-label={`Item ${index + 1}`} id={`review-item-${index}`} tabIndex={-1} className="review-entry">
    <div className="review-source">
      <span className="hidden font-bold md:block">Line {row.line}</span>
      <span className="hidden md:block">{row.excerpt}</span>
      <details className="md:hidden"><summary>See source · line {row.line}</summary><p>{row.excerpt}</p></details>
    </div>
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {row.time && <span className="font-bold text-accent tabular-nums">{row.time}{row.endTime ? " – " + row.endTime : ""}</span>}
          <h4 className="text-lg leading-tight font-bold">{row.title || "Untitled entry"}</h4>
          <p className="mt-1 text-base text-muted">{row.task ? (row.date ? "Due " + row.date : "No due date") : price ? [price.low == null ? "Price needed" : price.low + (price.high !== price.low && price.high != null ? "–" + price.high : "") + " " + price.currency, price.basis, price.optional && "Optional", price.includedIn && "Covered by an allowance"].filter(Boolean).join(" · ") : [journey?.mode === "other" ? "Transfer" : (journey?.mode || row.kind).replace(/^./, c => c.toUpperCase()), row.extra?.maybe && "Optional", row.endDate && row.endDate !== row.date && isDate(row.endDate) && "Until " + formatDay(row.endDate), row.booking === "booked" && "Marked booked in source"].filter(Boolean).join(" · ")}</p>
        </div>
        <button type="button" aria-expanded={open} className={btn.quiet + " shrink-0"} onClick={() => setOpen(v => !v)}>{open ? "Done" : "Edit"}</button>
      </div>
      {(row.tz || row.endTz) && <p className="text-sm text-muted">{[row.tz, row.endTz !== row.tz && row.endTz].filter(Boolean).join(" → ").replaceAll("_", " ")}</p>}
      {journey && (journey.departureTerminal || journey.arrivalTerminal || journey.target || journey.durationMin) && <p>{[journey.departureTerminal && "Depart " + journey.departureTerminal, journey.arrivalTerminal && "Arrive " + journey.arrivalTerminal, journey.target?.time && "Target " + journey.target.time, journey.durationMin && journey.durationMin + "–" + journey.durationMax + " min"].filter(Boolean).join(" · ")}</p>}
      {row.extra?.stay && <p>{[row.extra.stay.unit, row.extra.stay.rooms && row.extra.stay.rooms + " rooms", row.extra.stay.beds?.map(b => b.count + " " + b.type).join(", "), row.extra.stay.requestedBeds && row.extra.stay.requestedBeds + " beds requested", row.extra.stay.meals, row.extra.stay.sharing].filter(Boolean).join(" · ")}</p>}
      {row.extra?.links?.map(link => <p key={link.id} className="text-sm text-muted">Link · {link.url}</p>)}
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="text-sm font-semibold text-muted">{status}</span>
        {!booked && (!row.match || !!diff.length) && !row.duplicate && <button type="button" className={btn.quiet} onClick={() => patch({ selected: !row.selected })}>{row.selected ? "Exclude" : row.match ? "Use change" : "Restore"}</button>}
      </div>
      {diff.length > 0 && <div className="rounded-md bg-sunken p-3">{diff.map(change => <div key={change}>{change}</div>)}</div>}
      {booked && diff.length > 0 && <fieldset>
        <legend className="font-semibold">This reservation is booked</legend>
        <label className="flex min-h-11 items-center gap-2"><input type="radio" name={"booking-" + index} checked={!row.approved} onChange={() => patch({ approved: false, selected: false })} />Keep booking</label>
        <label className="flex min-h-11 items-center gap-2"><input type="radio" name={"booking-" + index} checked={!!row.approved} onChange={() => patch({ approved: true, selected: true })} />I reviewed this change. Update this booking.</label>
      </fieldset>}
      {warning && <p className="font-semibold text-todo">{warning}</p>}
      {problem && <p role="alert" className="font-semibold text-danger">{problem} Edit or exclude this row.</p>}
      {open && <div className="review-editor">
        {edit("title", row.task ? "Task" : "Title")}
        {price ? <>
          <div className="review-pair">
            {(["low", "high"] as const).map(key => <label className={label} key={key}>{key === "low" ? "From" : "To"}
              <input type="number" step="any" min="0" value={price[key] ?? ""} onChange={e => updateCost({ [key]: e.target.value ? Number(e.target.value) : undefined })} className={field} />
            </label>)}
            <label className={label}>Currency<input className={field} value={price.currency} onChange={e => updateCost({ currency: e.target.value.toUpperCase() })} /></label>
            <label className={label}>Price basis<select className={field} value={price.basis} onChange={e => updateCost({ basis: e.target.value as Estimate["basis"] })}>{["person", "group", "room-night", "day", "vehicle", "person-day"].map(value => <option key={value}>{value}</option>)}</select></label>
            <label className={label}>Quantity<input className={field} type="number" min={1} value={price.quantity ?? 1} onChange={e => updateCost({ quantity: +e.target.value })} /></label>
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!!price.optional} onChange={e => updateCost({ optional: e.target.checked })} />Optional</label>
          </div>
          <label className={label}>Source note<textarea className={field} value={price.note || ""} onChange={e => updateCost({ note: e.target.value })} /></label>
        </> : <>
          {!row.task && <label className={label}>Kind<select className={field} value={row.kind} onChange={e => patch({ kind: e.target.value as ItemKind })}>{["stay","flight","transport","activity","food","other"].map(k => <option key={k}>{k}</option>)}</select></label>}
          <div className="review-pair">
            {edit("date", row.task ? "Due date" : "Day", "date")}{edit("time", "Time", "time")}
            {!row.task && <>{edit("endDate", row.kind === "stay" ? "Check-out date" : "End date", "date")}{edit("endTime", "End time", "time")}</>}
            {zone(false)}{!row.task && zone(true)}
          </div>
          {(problem?.includes("twice") || row.fold || row.endFold) && <div className="review-pair">
            {(["fold", "endFold"] as const).map(k => <label key={k} className={label}>{k === "fold" ? "Start occurrence" : "End occurrence"}<select className={field} value={row[k] || ""} onChange={e => patch({ [k]: e.target.value || undefined })}><option value="">Choose</option><option value="earlier">First</option><option value="later">Second</option></select></label>)}
          </div>}
          {journey && <div className="review-pair">{(["origin", "destination"] as const).map(k => <label key={k} className={label}>{k === "origin" ? "Origin" : "Destination"}<input className={field} value={journey[k]?.name ?? ""} onChange={e => patch({ extra: { ...row.extra, journey: { ...journey, [k]: { ...journey[k], name: e.target.value } } } })} /></label>)}</div>}
          {!row.task && !booked && <>
            <label className={label}>Reservation<select className={field} value={row.booking} onChange={e => patch({ booking: e.target.value as ReviewRow["booking"] })}><option value="none">No reservation</option><option value="todo">Needs booking</option><option value="booked">Already booked</option></select></label>
            {row.booking !== "none" && edit("confirmation", "Confirmation number")}
          </>}
          <label className={label}>Notes<textarea className={field} value={row.notes} onChange={e => patch({ notes: e.target.value })} rows={2} /></label>
        </>}
        <div className="flex flex-wrap gap-2">
          {canSplit && <button type="button" className={btn.secondary} onClick={split}>Split entry</button>}
          {canMerge && <button type="button" className={btn.secondary} onClick={merge}>Merge with next</button>}
        </div>
      </div>}
    </div>
  </section>;
}
