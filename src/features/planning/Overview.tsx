"use client";

import { useEffect, useRef, useState } from "react";
import { useTrip } from "@/client/store";
import type { View } from "@/client/router";
import { bases, budget, each, range, shares, sizing, type BudgetTotal } from "@/domain/budget";
import { nights } from "@/domain/derive";
import { scheduleWarnings } from "@/domain/journey";
import { formatMinor, formatMoney, toMinor } from "@/domain/money";
import { nextTask } from "@/domain/readiness";
import { daysBetween, formatDay, todayIn, tripDates } from "@/domain/time";
import type { Estimate, Item, Todo } from "@/domain/types";
import { btn, field, label } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";
import { EditTodo } from "../todo/NextTask";
import { EstimateEditor } from "./EstimateEditor";
import { RoomPlan, capacity } from "./RoomPlan";

type SourcePanel = "overview" | "budget";
type Checkpoints = Partial<Record<SourcePanel, { top: number; expanded: string[]; focus?: string }>>;
export interface OverviewReturn {
  panel: SourcePanel;
  n: number;
  choices: Record<string, number>;
  convert: boolean;
  positions: Checkpoints;
}
type Panel =
  | { name: SourcePanel }
  | { name: "room"; item: Item }
  | { name: "cost"; line?: Estimate; item?: Item }
  | { name: "task"; task: Todo };
const headings = {
  overview: "Trip overview",
  budget: "Estimated costs",
  cost: "Edit estimate",
  room: "Room plan",
  task: "Before you go",
};
const subtitle = "display-heading text-2xl leading-tight";
const rule = "border-t border-line pt-4";
const formatPrice = (t: BudgetTotal, n: number) => (t.high > 0 ? each(t, n) + " " + t.currency : "Price needed");
/** Keep an empty draft while typing. The running comparison always has a valid divisor. */
function CountInput({ value, min, max, change }: { value: number; min: number; max: number; change: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const valid = (n: number) => Number.isInteger(n) && n >= min && n <= max;
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      className={field}
      value={draft ?? value}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => {
        const { value, valueAsNumber } = event.currentTarget;
        setDraft(value);
        if (valid(valueAsNumber)) change(valueAsNumber);
      }}
      onBlur={(event) => {
        const n = event.currentTarget.valueAsNumber;
        if (Number.isFinite(n) && !valid(n)) change(Math.min(max, Math.max(min, Math.floor(n))));
        else if (event.currentTarget.value === "" && min === 0) change(0);
        setDraft(null);
      }}
    />
  );
}

function GroupTotal({ t, n }: { t: BudgetTotal; n: number }) {
  const c = t.currency;
  const base = { ...t, low: t.low - t.optionalLow, high: t.high - t.optionalHigh };
  const distribution = shares(base.high, n);
  const extra = base.high % n;
  return (
    <section className="space-y-2 border-b border-line pb-4">
      <p className="font-semibold text-accent">Estimated per person · Base plan</p>
      <h3 className={subtitle + " tabular-nums"}>{formatPrice(base, n)}</h3>
      {extra > 0 && (
        <p className="text-muted">
          At the high end, {extra} pay {formatMinor(distribution[0], c)} and {n - extra} pay {formatMinor(distribution[n - 1], c)}
          . The earliest shares receive any extra minor units.
        </p>
      )}
      <dl className="space-y-2 tabular-nums">
        {[
          ["Estimated total", t.high ? range(t.low, t.high, c) : "Price needed"],
          ["Paid", formatMinor(t.paid, c)],
          ["Remaining", t.high ? range(Math.max(0, t.low - t.paid), Math.max(0, t.high - t.paid), c) : "Price needed"],
        ].map(([k, v]) => (
          <div className="flex flex-wrap justify-between gap-2" key={k}>
            <dt>{k}</dt>
            <dd className="font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      {t.optionalHigh > 0 && <p>Includes {range(t.optionalLow, t.optionalHigh, c)} extra for participants only.</p>}
      {t.optionalHigh > 0 &&
        t.lines.filter((l) => l.quote.optional && !l.included && l.participants > 0).every((l) => l.participants === n) && (
          <p className="font-semibold">With selected extras · {formatPrice(t, n)} each</p>
        )}
      {t.paid > t.high && <p className="text-todo">Payments exceed the estimate. Check linked costs and currencies.</p>}
      {!!t.missing && (
        <p className="text-todo">
          Partial total · {t.missing} {t.missing === 1 ? "price" : "prices"} needed.
        </p>
      )}
    </section>
  );
}

function PlanningRate() {
  const { trip, apply } = useTrip();
  const [error, setError] = useState("");
  const to = trip.homeCurrency || trip.currency;
  return (
    <details className={rule} data-disclosure="rates">
      <summary className="min-h-11 cursor-pointer font-bold">Planning exchange rates</summary>
      <p>For comparing estimates only. Paid expenses keep their original exchange rates.</p>
      {trip.planningFx?.map((r, i) => (
        <div className="flex flex-wrap items-center justify-between gap-2" key={r.from + r.to}>
          <span>
            1 {r.from} = {r.rate} {r.to} · {r.on}
          </span>
          <button
            type="button"
            className={btn.quiet}
            onClick={async () => {
              const res = await apply([{ op: "trip.update", set: { planningFx: trip.planningFx?.filter((_, at) => i !== at) } }]);
              if (!res.ok) setError(res.error);
            }}
          >
            Remove rate
          </button>
        </div>
      ))}
      <form
        className="mt-3 grid items-end gap-3 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const from = String(data.get("from")).toUpperCase();
          const rate = Number(data.get("rate")),
            on = String(data.get("date"));
          const list = (trip.planningFx || []).filter(
            (r) => !((r.from === from && r.to === to) || (r.from === to && r.to === from)),
          );
          const res = await apply([{ op: "trip.update", set: { planningFx: [...list, { from, to, rate, on }] } }]);
          setError(res.ok ? "" : res.error);
        }}
      >
        <label className={label}>
          From · 1 unit of
          <input
            required
            className={field}
            name="from"
            pattern="[a-zA-Z]{3}"
            maxLength={3}
            defaultValue={trip.currency === to ? "" : trip.currency}
          />
        </label>
        <label className={label}>
          Worth in {to}
          <input required type="number" step="any" min="0.00000001" name="rate" className={field} />
        </label>
        <label className={label}>
          Rate date
          <input required type="date" name="date" className={field} defaultValue={todayIn(trip.tz)} />
        </label>
        <button type="submit" className={btn.secondary}>
          Save planning rate
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}

export function Overview({
  close,
  leave,
  resume,
}: {
  close: () => void;
  leave: (view: View, state: OverviewReturn) => void;
  resume?: OverviewReturn;
}) {
  const { trip, apply, online, syncedAt, queued, held } = useTrip();
  const [panel, setPanel] = useState<Panel>({ name: resume?.panel ?? "overview" });
  const [n, setN] = useState(resume?.n ?? sizing(trip));
  const [choices, setChoices] = useState<Record<string, number>>(resume?.choices ?? {});
  const [convert, setConvert] = useState(resume?.convert ?? false);
  const content = useRef<HTMLDivElement>(null);
  const positions = useRef<Checkpoints>(resume?.positions ?? {});

  function remember(focus?: string) {
    const body = content.current;
    if (!body || (panel.name !== "budget" && panel.name !== "overview")) return;
    positions.current[panel.name] = {
      top: body.scrollTop,
      expanded: Array.from(
        body.querySelectorAll<HTMLDetailsElement>("details[open][data-disclosure]"),
        (row) => row.dataset.disclosure!,
      ),
      focus,
    };
  }

  useEffect(() => {
    const body = content.current;
    if (!body || (panel.name !== "budget" && panel.name !== "overview")) return;
    const saved = positions.current[panel.name];
    if (!saved) return;
    for (const row of body.querySelectorAll<HTMLDetailsElement>("details[data-disclosure]")) {
      row.open = saved.expanded.includes(row.dataset.disclosure!);
    }
    if (saved.focus) {
      body.querySelector<HTMLElement>(`[data-return-to="${CSS.escape(saved.focus)}"]`)?.focus({ preventScroll: true });
    }
    body.scrollTop = saved.top;
  }, [panel.name]);
  const [error, setError] = useState("");
  const lastPanel = useRef<Panel>({ name: "overview" });
  const totals = budget(trip, n, choices, convert);
  const original = budget(trip, sizing(trip));
  const nightsList = nights(trip);
  const count = (kind: string) => nightsList.filter((t) => t.coverage === kind).length;
  const task = nextTask(trip, syncedAt);
  const warnings = scheduleWarnings(trip);
  const open = (next: Panel) => {
    remember();
    lastPanel.current = panel;
    setPanel(next);
  };
  const back = () =>
    setPanel(panel.name === "cost" || panel.name === "room" || panel.name === "task" ? lastPanel.current : { name: "overview" });
  function source(view: View, focus: string) {
    if (panel.name !== "overview" && panel.name !== "budget") return;
    remember(focus);
    leave(view, { panel: panel.name, n, choices, convert, positions: positions.current });
  }
  function linkedStop(q: Estimate) {
    const id = q.itemId;
    if (!id) return null;
    if (!trip.items.some((item) => item.id === id)) return <p>Stop removed · Review this estimate.</p>;
    const key = "cost-" + q.id;
    return (
      <button type="button" className={btn.quiet} data-return-to={key} onClick={() => source({ tab: "item", itemId: id }, key)}>
        Open linked stop
      </button>
    );
  }
  const options = trip.estimates?.filter((q) => q.optional && !q.includedIn) ?? [];
  const summary = original
    .filter((t) => t.high)
    .map((t) => formatPrice(t, sizing(trip)))
    .join(" + ");
  if (panel.name === "task") return <EditTodo todo={panel.task} onClose={back} />;
  return (
    <Sheet
      key={panel.name}
      contentRef={content}
      open
      wide
      title={headings[panel.name]}
      onClose={close}
      headerAction={
        panel.name !== "overview" && (
          <button type="button" className={btn.quiet} onClick={back}>
            Back
          </button>
        )
      }
    >
      <div className="space-y-5 wrap-anywhere">
        {panel.name === "overview" && (
          <>
            <div>
              <p className="font-semibold text-accent">
                {tripDates(trip)} · {daysBetween(trip.startDate, trip.endDate) + 1} days
              </p>
              <h3 className="display-heading mt-1 text-3xl">{trip.name}</h3>
              <p className="mt-1">{trip.route?.join(" → ") || trip.destination}</p>
              <p>
                {trip.plannedCount ? sizing(trip) + " travelers planned" : "Group size open"}
                {trip.ptoDays !== undefined ? " · " + trip.ptoDays + " weekdays off" : ""}
              </p>
            </div>
            {task && (
              <button
                type="button"
                className="block w-full border-l-2 border-todo bg-todo-soft p-4 text-left"
                onClick={() => open({ name: "task", task })}
              >
                <span className="font-semibold text-todo">Next decision</span>
                <strong className="mt-1 block text-lg">{task.text}</strong>
                <span className="mt-2 block text-accent underline">Open task</span>
              </button>
            )}
            <button
              type="button"
              className="flex w-full flex-wrap items-center justify-between gap-2 border-y border-line py-4 text-left"
              onClick={() => open({ name: "budget" })}
            >
              <span>
                <span className="block font-semibold text-accent">Estimated per person</span>
                <strong className="text-xl tabular-nums">{summary || "Price needed"}</strong>
                <span className="block">Based on {sizing(trip)} travelers · Extras off</span>
              </span>
              <span className="font-bold text-accent underline">View budget</span>
            </button>
            <section>
              <h3 className={subtitle}>Where you’ll sleep</h3>
              <p className="mt-1">
                {count("lodging")} nights in lodging · {count("transit")} in transit · {count("missing")} uncovered
              </p>
              {nightsList
                .filter((t) => t.coverage === "missing")
                .map((t) => (
                  <button
                    key={t.date}
                    className={btn.quiet}
                    onClick={() => {
                      close();
                      requestAnimationFrame(() => document.getElementById("day-" + t.date)?.scrollIntoView({ block: "start" }));
                    }}
                  >
                    {formatDay(t.date)} · Find a stay
                  </button>
                ))}
              {trip.items
                .filter((i) => i.kind === "stay" && i.stage !== "cancelled")
                .map((item) => (
                  <div className="mt-3 space-y-2 border-t border-line pt-4" key={item.id}>
                    <strong>{item.title}</strong>
                    <p>
                      {item.start && formatDay(item.start.date)}
                      {item.end ? " – " + formatDay(item.end.date) : ""} ·{" "}
                      {item.booking?.state === "booked"
                        ? "Booked"
                        : item.stage === "requested"
                          ? "Quote requested"
                          : item.booking?.state === "todo"
                            ? "To book"
                            : "Proposed"}
                    </p>
                    {item.stay?.unit && <p>{item.stay.unit}</p>}
                    <p>{capacity(item.stay || {}, sizing(trip))}</p>
                    {item.stay?.beds && <p>{item.stay.beds.map((b) => b.count + " " + b.type).join(" · ")}</p>}
                    {item.stay?.meals && <p>{item.stay.meals}</p>}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={btn.secondary} onClick={() => open({ name: "room", item })}>
                        Adjust rooms
                      </button>
                      <button
                        type="button"
                        className={btn.quiet}
                        data-return-to={"stay-" + item.id}
                        onClick={() => source({ tab: "item", itemId: item.id }, "stay-" + item.id)}
                      >
                        View stay
                      </button>
                    </div>
                  </div>
                ))}
            </section>
            {warnings.length > 0 && (
              <section className={rule}>
                <h3 className={subtitle}>Connections to check</h3>
                {warnings.map((w, i) => (
                  <button
                    key={i}
                    type="button"
                    className="block min-h-11 w-full py-2 text-left font-semibold text-todo underline"
                    data-return-to={"warning-" + w.itemId + "-" + i}
                    onClick={() => source({ tab: "item", itemId: w.itemId }, "warning-" + w.itemId + "-" + i)}
                  >
                    {w.message}
                  </button>
                ))}
              </section>
            )}
            <p className={rule + " text-muted"}>
              Saved on this device {new Date(syncedAt).toLocaleString()} · {queued + held.length} pending.{" "}
              {online ? "Online" : "Offline"}. Replies, live updates and sharing need a connection.
            </p>
          </>
        )}
        {panel.name === "room" && <RoomPlan item={panel.item} count={n} done={back} />}
        {panel.name === "cost" && <EstimateEditor line={panel.line} item={panel.item} done={back} />}
        {panel.name === "budget" && (
          <>
            <div>
              <p className={subtitle}>Based on {n} travelers</p>
              <p className="mt-2">Compare group sizes. Replies, confirmed travelers and the published proposal stay unchanged.</p>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                {Array.from(new Set([Math.max(1, sizing(trip) - 2), Math.max(1, sizing(trip) - 1), sizing(trip)])).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-label={"Compare " + k + " travelers"}
                    className={k === n ? btn.primary : btn.secondary}
                    aria-pressed={n === k}
                    onClick={() => setN(k)}
                  >
                    {k}
                  </button>
                ))}
                <label className={label + " w-24"}>
                  Travelers
                  <CountInput value={n} min={1} max={500} change={setN} />
                </label>
              </div>
              {trip.plannedCount !== n && (
                <div className="mt-3">
                  <p className="text-todo">
                    Recheck bed sharing, vehicles and minimum group rates before relying on this comparison.
                  </p>
                  <button
                    type="button"
                    className={btn.quiet}
                    onClick={async () => {
                      const result = await apply([{ op: "trip.update", set: { plannedCount: n } }]);
                      setError(result.ok ? "" : result.error);
                    }}
                  >
                    Set {n} as the planned group
                  </button>
                </div>
              )}
              {error && <p role="alert">{error}</p>}
            </div>
            {!!trip.planningFx?.length && (
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={convert}
                  onChange={(e) => setConvert(e.target.checked)}
                  className="size-5 accent-accent"
                />
                Approximate in {trip.homeCurrency || trip.currency} with planning rates
              </label>
            )}
            <div aria-live="polite" className="space-y-3">
              {totals.map((t) => (
                <GroupTotal key={t.currency} t={t} n={n} />
              ))}
              {!totals.length && <p>Price needed. Add the first estimate below.</p>}
            </div>
            <p>
              Totals cover the selected group. Only payments linked to counted bookings reduce remaining costs. Settlements and
              other spending stay in Expenses.
            </p>
            {!!options.length && (
              <section className={rule + " space-y-2"}>
                <h3 className={subtitle}>Optional extras</h3>
                {options.map((q) => {
                  const selected = Math.min(n, choices[q.id] || 0);
                  const line = totals.flatMap((t) => t.lines).find((l) => l.quote.id === q.id);
                  const c = line?.rate ? trip.homeCurrency || trip.currency : q.currency;
                  return (
                    <div key={q.id} className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <strong>{q.title}</strong>
                        <p>
                          {line?.low !== undefined && line.high !== undefined
                            ? range(Math.round(line.low / (selected || 1)), Math.round(line.high / (selected || 1)), c) +
                              " per participant"
                            : "Price needed"}
                        </p>
                        {!!q.minPeople && selected > 0 && selected < q.minPeople && (
                          <p className="text-todo">New quote needed below {q.minPeople} people.</p>
                        )}
                      </div>
                      <label className={label + " w-28"}>
                        Participants
                        <CountInput
                          value={selected}
                          min={0}
                          max={n}
                          change={(value) => setChoices((prev) => ({ ...prev, [q.id]: value }))}
                        />
                      </label>
                    </div>
                  );
                })}
              </section>
            )}
            <section className={rule}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className={subtitle}>Cost breakdown</h3>
                <button type="button" className={btn.secondary} onClick={() => open({ name: "cost" })}>
                  Add estimate
                </button>
              </div>
              {totals.flatMap((t) =>
                t.lines.map(({ quote: q, low, high, booked, included, rate, participants }) => {
                  const saved = trip.estimates?.find((e) => e.id === q.id);
                  return (
                    <details key={q.id} data-disclosure={"quote-" + q.id} className="border-b border-line py-2">
                      <summary className="min-h-11 cursor-pointer py-1">
                        <strong>{q.title}</strong>
                        {booked
                          ? " · Reservation price"
                          : included
                            ? " · Included in " + included
                            : q.optional
                              ? " · Optional"
                              : ""}
                        <span className="block pl-5 tabular-nums">
                          {q.low === undefined
                            ? "Price needed"
                            : range(toMinor(q.low, q.currency), toMinor(q.high ?? q.low, q.currency), q.currency) +
                              " " +
                              q.currency +
                              " " +
                              bases[q.basis] +
                              ((q.quantity || 1) > 1 ? " × " + q.quantity : "")}
                        </span>
                      </summary>
                      <div className="space-y-2 px-3 pb-3">
                        {participants > 0 && low !== undefined && high !== undefined && !included && (
                          <p>
                            {rate ? "Approx. " : ""}
                            {range(low, high, t.currency)} {t.currency} for the group
                          </p>
                        )}
                        {rate && (
                          <p>
                            1 {rate.from} = {rate.rate} {rate.to} · {rate.on}
                          </p>
                        )}
                        <p>
                          {[q.category, q.scope, q.source, q.checkedOn ? "Checked " + q.checkedOn : "Date not verified"]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        {q.note && <p>{q.note}</p>}
                        {q.minPeople && q.minPeople > n && (
                          <p className="text-todo">Check the quote for fewer than {q.minPeople} travelers.</p>
                        )}
                        {booked && saved && <p>Replaces the linked estimate. No payment is assumed.</p>}
                        {saved && (
                          <button type="button" className={btn.secondary} onClick={() => open({ name: "cost", line: saved })}>
                            Edit estimate
                          </button>
                        )}
                        {linkedStop(q)}
                      </div>
                    </details>
                  );
                }),
              )}
              {trip.estimates
                ?.filter((q) => q.includedIn && !totals.some((t) => t.lines.some((l) => l.quote.id === q.id)))
                .map((q) => (
                  <details key={q.id} data-disclosure={"quote-" + q.id} className="border-b border-line py-2">
                    <summary className="min-h-11 cursor-pointer py-1">
                      <strong>{q.title}</strong> ·{" "}
                      {q.low === undefined ? "Price needed" : formatMoney(q.low, q.currency) + " " + q.currency} · Included in{" "}
                      {trip.estimates?.find((a) => a.id === q.includedIn)?.title || "removed estimate"}
                    </summary>
                    <div className="space-y-2 px-3 pb-3">
                      <p>
                        {[q.source, q.checkedOn ? "Checked " + q.checkedOn : "Date not verified"].filter(Boolean).join(" · ")}
                      </p>
                      <button type="button" className={btn.secondary} onClick={() => open({ name: "cost", line: q })}>
                        Edit estimate
                      </button>
                      {linkedStop(q)}
                    </div>
                  </details>
                ))}
              {trip.exclusions && <p className="mt-3">Excluded · {trip.exclusions}</p>}
            </section>
            <PlanningRate />
            <button
              type="button"
              className={btn.secondary}
              data-return-to="expenses"
              onClick={() => source({ tab: "expenses" }, "expenses")}
            >
              Paid expenses &amp; settlements
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}
