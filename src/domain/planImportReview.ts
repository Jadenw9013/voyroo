import { z } from "zod";
import { roundMoney } from "./money";
import { EstimateSchema, FirstName, ItemSchema, TodoSchema, TripSchema, type Op } from "./schema";
import { daysBetween, instantOf, isDate, isZone, wallTimeIssue } from "./time";
import { factId, IMPORT_ROWS, matchReviewRow, planRowItem, planRowProblem, type ImportReview, type ReviewRow } from "./planImport";
import type { Estimate, Item, Todo, Trip } from "./types";

// No people, payments, reactions, ownership, secrets, or discussion threads
// are accepted from a planner. Only explicitly reviewed planning facts cross.
const importedItem = ItemSchema.omit({ comments: true, reactions: true, contact: true, checklist: true, who: true })
  .refine(item => !item.stage || ["proposed", "requested", "todo"].includes(item.stage));
export const ReviewedPlanSchema = TripSchema.pick({
  name: true, destination: true, startDate: true, endDate: true, tz: true, homeCurrency: true, currency: true,
  route: true, plannedCount: true, ptoDays: true, exclusions: true, planningFx: true,
}).extend({
  items: z.array(importedItem).max(IMPORT_ROWS),
  todos: z.array(TodoSchema.omit({ who: true }).extend({ done: z.literal(false) })).max(IMPORT_ROWS),
  estimates: z.array(EstimateSchema).max(IMPORT_ROWS),
}).strict().superRefine((value, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: "custom", message });
  if (value.items.length + value.todos.length + value.estimates.length > IMPORT_ROWS) fail("Split this itinerary into smaller sections.");
  if (value.endDate < value.startDate || daysBetween(value.startDate, value.endDate) > 365) fail("Choose a trip of one year or less.");
  for (const item of value.items) {
    const start = item.start, end = item.end;
    if (start && (start.date < value.startDate || start.date > value.endDate) || end && (!start || end.date > value.endDate)) fail("Check dates against the trip.");
    if (wallTimeIssue(start, value.tz) || wallTimeIssue(end, value.tz)) fail("Check the local clock on this day.");
    if (item.kind === "stay" && start && (!end || start.date >= end.date)) fail("Choose a checkout after the first night.");
    if (item.journey?.mode === "flight" && (!start?.tz || !end?.tz)) fail("Choose departure and arrival time zones.");
  }
  for (const cost of value.estimates) if ([cost.low, cost.high].some(n => n !== undefined && roundMoney(n, cost.currency) !== n)) fail("Check currency precision.");
});
export type ReviewedPlan = z.infer<typeof ReviewedPlanSchema>;
export const ImportedCreateSchema = z.object({
  id: z.string().uuid(), travelerName: FirstName, reviewed: ReviewedPlanSchema, homeTz: z.string().max(64).refine(isZone),
}).strict();

export function taskFor(row: ReviewRow): Todo {
  const due = row.date ? { date: row.date, ...(row.time && { time: row.time }), ...(row.tz && { tz: row.tz }), ...(row.fold && { fold: row.fold }) } : undefined;
  return { ...row.task!, text: row.title.trim(), id: row.match || row.key, sourceId: row.key, ...(row.notes && { note: row.notes }), due };
}

export function estimateFor(row: ReviewRow): Estimate {
  return { ...row.cost!, title: row.title.trim(), id: row.match || row.key, sourceId: row.key };
}

export function rowProblem(row: ReviewRow, facts: ImportReview["facts"]): string | null {
  if (!row.selected) return null;
  if (row.cost) {
    const { currency, low, high } = row.cost;
    if (!/^[A-Z]{3}$/.test(currency)) return "Confirm the currency, such as JPY or CNY.";
    if (!EstimateSchema.safeParse(estimateFor(row)).success || [low, high].some(n => n !== undefined && roundMoney(n, currency) !== n)) return "Check the title, amount, range and currency precision.";
    return null;
  }
  if (row.task) {
    const value = taskFor(row);
    return !TodoSchema.safeParse(value).success ? "Check the task text, deadline and time zone." : wallTimeIssue(value.due, facts.tz);
  }
  const issue = planRowProblem(row, facts.tz);
  if (issue) return issue;
  if (row.date && (row.date < facts.startDate || row.date > facts.endDate || row.endDate > facts.endDate)) return "Outside trip dates. Edit this day or the trip dates, or exclude this row.";
  if (row.kind === "stay" && row.date && row.endDate <= row.date) return "Choose a checkout after the first night.";
  if (row.extra?.journey?.mode === "flight" && (!row.tz || !row.endTz)) return "Choose both airport time zones.";
  const item = planRowItem(row, row.key, "Traveler");
  const checked = ItemSchema.safeParse(item);
  if (!checked.success) return "Check " + checked.error.issues[0].path.join(" ") + ". " + checked.error.issues[0].message;
  return wallTimeIssue(item.start, facts.tz) || wallTimeIssue(item.end, facts.tz);
}

export function overlapWarnings(rows: ReviewRow[], tz: string, trip?: Trip) {
  const warnings = new Map<ReviewRow, string>();
  if (!tz || !isZone(tz)) return warnings;
  const entries: { row?: ReviewRow; label: string; start: number; end: number }[] = [];
  const touched = new Set(rows.filter(r => r.selected).map(r => r.match));
  const add = (item: Item, row?: ReviewRow) => {
    if (item.kind === "stay" || item.freeTime || item.maybe || !item.start?.time || !isDate(item.start.date) || (item.start.tz && !isZone(item.start.tz)) || (item.end?.tz && !isZone(item.end.tz))) return;
    const start = instantOf(item.start, tz), end = instantOf(item.end, tz);
    if (start !== null) entries.push({ row, label: item.title, start, end: end ?? start + 1 });
  };
  for (const item of trip?.items || []) if (!touched.has(item.id)) add(item);
  for (const row of rows) if (row.selected && !row.cost && !row.task) add(planRowItem(row, row.key, "Traveler"), row);
  for (const entry of entries) {
    if (!entry.row) continue;
    const other = entries.find(o => o !== entry && entry.start < o.end && o.start < entry.end);
    if (other) warnings.set(entry.row, "Overlaps “" + other.label + "”. Check both times.");
  }
  return warnings;
}

// Compare only fields supplied in the paste. Omitted addresses, confirmations,
// notes and private annotations are not instructions to erase known details.
function comparable(value: unknown): string {
  if (value && typeof value === "object") return JSON.stringify(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, comparable(v)]));
  return String(value);
}
function changed<T extends object>(before: T, next: Partial<T>) {
  return Object.fromEntries(Object.entries(next).filter(([k, value]) => value !== undefined && comparable(value) !== comparable(before[k as keyof T])));
}

export function rowOp(row: ReviewRow, trip: Trip, who: string): Op | null {
  const id = row.match || matchReviewRow(row, trip);
  if (row.task) {
    const todo = taskFor(row);
    const old = trip.todos.find(task => task.id === id);
    if (!old) return { op: "todo.add", todo };
    const set = changed(old, { text: todo.text, due: todo.due, note: todo.note, itemId: todo.itemId });
    return Object.keys(set).length ? { op: "todo.update", id: old.id, set } : null;
  }
  if (row.cost) {
    const estimate = estimateFor(row);
    const old = trip.estimates?.find(cost => cost.id === id);
    if (!old) return { op: "estimate.add", estimate };
    const set = changed(old, { ...estimate, id: old.id, sourceId: old.sourceId });
    return Object.keys(set).length ? { op: "estimate.update", id: old.id, set } : null;
  }
  const item = planRowItem(row, row.key, who);
  const old = trip.items.find(i => i.id === id);
  if (!old) return { op: "item.add", item };
  const set = changed(old, {
    title: item.title, kind: item.kind, start: item.start, end: item.end,
    city: item.city, maybe: item.maybe, sleepsHere: item.sleepsHere, freeTime: item.freeTime,
    ...(item.stay && { stay: { ...old.stay, ...item.stay } }),
    ...(item.journey && { journey: { ...old.journey, ...item.journey } }),
    ...(item.place && { place: { ...old.place, ...item.place } }),
    ...(item.booking && { booking: { ...old.booking, ...item.booking } }),
    ...(item.notes && !old.notes?.includes(item.notes) && { notes: [old.notes, item.notes].filter(Boolean).join("\n") }),
  });
  return Object.keys(set).length ? { op: "item.update", id: old.id, set } : null;
}

export function rowDiff(row: ReviewRow, trip: Trip) {
  if (!row.match) return [];
  const op = rowOp(row, trip, "Traveler");
  if (!op || !("set" in op)) return [];
  const old = row.task ? trip.todos.find(t => t.id === row.match) : row.cost ? trip.estimates?.find(e => e.id === row.match) : trip.items.find(i => i.id === row.match);
  const label = (value: unknown): string => {
    if (value === undefined || value === null) return "not specified";
    if (typeof value === "object") return Object.values(value).filter(v => v != null).map(label).join(" · ");
    return String(value);
  };
  return Object.entries(op.set).map(([key, value]) => key + " · " + label(old?.[key as keyof typeof old]) + " → " + label(value));
}

export function reviewedValues(review: ImportReview) {
  const selected = review.rows.filter(r => r.selected);
  const items = selected.filter(row => !row.task && !row.cost).map(row => {
    const item = planRowItem(row, row.key, "Traveler");
    delete item.who;
    return item;
  });
  const todos = selected.filter(row => row.task).map(taskFor);
  const estimates = selected.filter(row => row.cost).map(estimateFor);
  const itemIds = new Set(items.map(i => i.id));
  const estimateIds = new Set(estimates.map(e => e.id));
  for (const task of todos) if (task.itemId && !itemIds.has(task.itemId)) delete task.itemId;
  for (const cost of estimates) {
    if (cost.itemId && !itemIds.has(cost.itemId)) delete cost.itemId;
    if (cost.includedIn && !estimateIds.has(cost.includedIn)) delete cost.includedIn;
  }
  return { ...review.facts, items, todos, estimates };
}

const detailLabels = { plannedCount: "Planned travelers", ptoDays: "Weekdays off", route: "Route", planningFx: "Planning exchange rates", exclusions: "Excluded costs" };
type DetailKey = keyof typeof detailLabels;
function detailText(value: Trip[DetailKey]) {
  if (Array.isArray(value)) return value.map(v => typeof v === "string" ? v : "1 " + v.from + " = " + v.rate + " " + v.to + " (" + v.on + ")").join(" · ");
  return String(value ?? "Not set");
}

// Approval covers the exact saved and proposed values. A resumed draft cannot
// overwrite a newer headcount or rate based on consent to an older comparison.
export function detailDiff(review: ImportReview, trip: Trip) {
  const facts = { ...review.facts };
  if (facts.planningFx?.length) {
    const rates = [...(trip.planningFx ?? [])];
    for (const next of facts.planningFx) {
      const index = rates.findIndex(r => r.from === next.from && r.to === next.to || r.from === next.to && r.to === next.from);
      if (index < 0) rates.push(next);
      else rates[index] = next;
    }
    facts.planningFx = rates;
  }
  return (Object.keys(detailLabels) as DetailKey[]).flatMap(key => {
    const value = facts[key], saved = trip[key];
    if (value === undefined || comparable(value) === comparable(saved)) return [];
    const token = factId(JSON.stringify([key, saved, value]));
    return [{
      key, value, token, label: detailLabels[key], before: detailText(saved), after: detailText(value),
      selected: !!review.approvedDetails?.includes(token), invalid: !TripSchema.shape[key].safeParse(value).success,
    }];
  });
}

export function importOps(review: ImportReview, trip: Trip, who: string) {
  const ops: Op[] = [];
  const chosen = detailDiff(review, trip).filter(d => d.selected);
  if (chosen.some(d => d.invalid)) throw new Error("Check the selected trip details or keep the saved values.");
  const set = Object.fromEntries(chosen.map(d => [d.key, d.value]));
  if (Object.keys(set).length) ops.push({ op: "trip.update", set });
  for (const row of review.rows) {
    if (!row.selected) continue;
    const op = rowOp(row, trip, who);
    if (!op) continue;
    if (op.op === "item.update" && trip.items.find(i => i.id === op.id)?.booking?.state === "booked" && !row.approved) throw new Error("Review the reservation change separately, or keep the original booking.");
    if (row.match && "item" in op) throw new Error("A matched item was removed. Review the source against the latest itinerary.");
    ops.push(op);
  }
  return ops;
}

export function splitRow(rows: ReviewRow[], index: number) {
  const row = rows[index];
  const [first, ...rest] = row.title.split(/\s+(?:and|then)\s+|[;,]\s*/i);
  const extra = { ...row, title: rest.join(", "), match: undefined, key: factId(row.key + ":split:" + rows.length), selected: true, approved: false, duplicate: false };
  if (row.cost) extra.cost = { ...row.cost, id: extra.key, sourceId: extra.key };
  if (row.task) extra.task = { ...row.task, id: extra.key, sourceId: extra.key };
  return [...rows.slice(0, index), { ...row, title: first }, extra, ...rows.slice(index + 1)];
}

export function mergeRows(rows: ReviewRow[], index: number) {
  const a = rows[index], b = rows[index + 1];
  if (!a || !b || a.category !== b.category || a.cost || a.match || b.match) return rows;
  return [...rows.slice(0, index), { ...a, title: a.title + " · " + b.title, excerpt: a.excerpt + "\n" + b.excerpt, notes: [a.notes, b.notes, b.excerpt].filter(Boolean).join("\n"), endDate: b.endDate || a.endDate, endTime: b.endTime || a.endTime }, { ...b, selected: false, warning: "Merged into the preceding row." }, ...rows.slice(index + 2)];
}
