import { balancesByCurrency, combinedBalances, homeCurrency } from "./expenses";
import { formatMoney, toMinor } from "./money";
import { repaymentMode } from "./repayment-mode";
import type { Op } from "./schema";
import { formatDay } from "./time";
import type { CheckItem, Comment, Expense, Item, Link, PackEntry, Reaction, Todo, Trip } from "./types";

export type { Op } from "./schema";

export type OpErrorCode = "missing" | "duplicate" | "invalid" | "needs_confirmation" | "forbidden";

export class OpError extends Error {
  constructor(
    public code: OpErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Keys of an item whose values are objects that merge one level deep. */
const NESTED = new Set(["place", "contact", "booking"]);

type Patch = Record<string, unknown>;
type Obj = Record<string, unknown>;

const clamp = (i: number | undefined, len: number) => (i === undefined ? len : Math.max(0, Math.min(i, len)));

function insertAt<T>(list: T[], value: T, index?: number): T[] {
  const out = list.slice();
  out.splice(clamp(index, out.length), 0, value);
  return out;
}

/** Applies a patch: null removes a key; nested details merge. */
function patchItem(prev: Item, set: Patch): Item {
  const next: Obj = { ...prev };
  for (const [k, v] of Object.entries(set)) {
    if (v === null || v === undefined) {
      delete next[k];
    } else if (NESTED.has(k)) {
      const merged: Obj = { ...((prev as unknown as Obj)[k] as Obj | undefined) };
      for (const [sk, sv] of Object.entries(v as Obj)) {
        if (sv === null) delete merged[sk];
        else merged[sk] = sv;
      }
      if (k === "booking" && !merged.state) merged.state = merged.confirmation ? "booked" : "todo";
      if (Object.keys(merged).length) next[k] = merged;
      else delete next[k];
    } else {
      next[k] = v;
    }
  }
  return next as unknown as Item;
}

/** Keys of the trip that merge one level deep, so two people correcting different lines both land. */
const TRIP_NESTED = new Set(["essentials"]);

function mergeOne(prev: Obj | undefined, set: Obj): Obj | undefined {
  const merged: Obj = { ...prev };
  for (const [k, v] of Object.entries(set)) {
    if (v === null) delete merged[k];
    else merged[k] = v;
  }
  return Object.keys(merged).length ? merged : undefined;
}

/** The patch that puts back whatever `set` is about to change. */
function inversePatch(prev: Obj, set: Patch, nested = NESTED): Patch {
  const inv: Patch = {};
  for (const [k, v] of Object.entries(set)) {
    const before = prev[k];
    if (nested.has(k) && v !== null && before !== undefined) {
      const sub: Obj = {};
      for (const sk of Object.keys(v as Obj)) sub[sk] = (before as Obj)[sk] ?? null;
      inv[k] = sub;
    } else {
      // Includes a booking this patch creates from nothing: undo removes it whole, default state and all.
      inv[k] = before ?? null;
    }
  }
  return inv;
}

function findItem(trip: Trip, id: string): { item: Item; index: number } {
  const index = trip.items.findIndex((i) => i.id === id);
  if (index < 0) throw new OpError("missing", `No item "${id}". Someone may have removed it.`);
  return { item: trip.items[index], index };
}

function replaceItem(trip: Trip, index: number, item: Item): Trip {
  const items = trip.items.slice();
  items[index] = item;
  return { ...trip, items };
}

function findTodo(trip: Trip, id: string): { todo: Todo; index: number } {
  const index = trip.todos.findIndex((t) => t.id === id);
  if (index < 0) throw new OpError("missing", `No to-do "${id}". Someone may have removed it.`);
  return { todo: trip.todos[index], index };
}

function findExpense(trip: Trip, id: string): { expense: Expense; index: number; list: Expense[] } {
  const list = trip.expenses ?? [];
  const index = list.findIndex((e) => e.id === id);
  if (index < 0) throw new OpError("missing", "That expense isn't on the trip any more. Someone may have removed it.");
  return { expense: list[index], index, list };
}

/** No expenses left: no list at all, the way a trip from before expenses looks. */
function withExpenses(trip: Trip, list: Expense[]): Trip {
  const next: Trip = { ...trip, expenses: list };
  if (!list.length) delete next.expenses;
  return next;
}

/** Recheck the balances against this version of the trip before recording a suggested payment. */
function checkedPayment(trip: Trip, expense: Expense, basis: NonNullable<Expense["settlementBasis"]>, expected?: { fromNet: number; toNet: number }): Expense {
  const recipient = expense.split.how === "exact" && expense.split.among.length === 1 ? expense.split.among[0].name : null;
  if (!expense.settlement || !recipient || recipient === expense.paidBy) {
    throw new OpError("invalid", "A repayment needs one payer and one other person receiving it.");
  }
  const list = trip.expenses ?? [];
  const home = homeCurrency(trip);
  const mode = repaymentMode(list, home);
  if ((mode === "original" || mode === "combined") && mode !== basis) throw new OpError("invalid", "The group is already settling up in another currency view. Check the latest balances.");
  let people;
  if (basis === "combined") {
    if (expense.currency !== home) throw new OpError("invalid", "Record the converted payment in the trip’s home currency.");
    const combined = combinedBalances(list, home, null);
    if (combined.left.length) throw new OpError("invalid", "The group needs a saved exchange rate for every expense to settle in the home currency.");
    people = combined.people;
  } else {
    const [balances] = balancesByCurrency(list.filter((e) => e.currency === expense.currency));
    people = balances?.people ?? [];
  }
  const fromNet = people.find((p) => p.name === expense.paidBy)?.net ?? 0;
  const toNet = people.find((p) => p.name === recipient)?.net ?? 0;
  if (expected && (fromNet !== expected.fromNet || toNet !== expected.toNet)) {
    throw new OpError("invalid", "The balances changed. Check the recorded payments and the remaining balance before recording this payment again.");
  }
  const amount = toMinor(expense.amount, expense.currency);
  if (amount <= 0 || amount > Math.min(-fromNet, toNet)) throw new OpError("invalid", "Enter a payment within the remaining balance.");
  return { ...expense, settlementBasis: basis };
}

function findPack(trip: Trip, id: string): { entry: PackEntry; index: number; list: PackEntry[] } {
  const list = trip.packing ?? [];
  const index = list.findIndex((p) => p.id === id);
  if (index < 0) throw new OpError("missing", "That's no longer on the packing list. Someone may have removed it.");
  return { entry: list[index], index, list };
}

function replacePack(trip: Trip, list: PackEntry[], index: number, entry: PackEntry): Trip {
  const packing = list.slice();
  packing[index] = entry;
  return { ...trip, packing };
}

/** Applies one op. Returns the new trip and the ops that would undo it. Never mutates `trip`. */
export function applyOp(trip: Trip, op: Op): { trip: Trip; inverse: Op[] } {
  switch (op.op) {
    case "item.add": {
      if (trip.items.some((i) => i.id === op.item.id)) throw new OpError("duplicate", `An item "${op.item.id}" already exists.`);
      return { trip: { ...trip, items: insertAt(trip.items, op.item as Item, op.index) }, inverse: [{ op: "item.remove", id: op.item.id }] };
    }
    case "item.update": {
      const { item, index } = findItem(trip, op.id);
      const inverse = inversePatch(item as unknown as Obj, op.set as Patch);
      return {
        trip: replaceItem(trip, index, patchItem(item, op.set as Patch)),
        inverse: [{ op: "item.update", id: op.id, set: inverse } as Op],
      };
    }
    case "item.remove": {
      const { item, index } = findItem(trip, op.id);
      return {
        trip: { ...trip, items: trip.items.filter((i) => i.id !== op.id) },
        inverse: [{ op: "item.add", item, index } as Op],
      };
    }
    case "link.add": {
      const { item, index } = findItem(trip, op.itemId);
      const links = item.links ?? [];
      if (links.some((l) => l.id === op.link.id)) throw new OpError("duplicate", `That link is already on "${item.title}".`);
      return {
        trip: replaceItem(trip, index, { ...item, links: insertAt(links, op.link as Link, op.index) }),
        inverse: [{ op: "link.remove", itemId: op.itemId, linkId: op.link.id }],
      };
    }
    case "link.update": {
      const { item, index } = findItem(trip, op.itemId);
      const links = item.links ?? [];
      const li = links.findIndex((l) => l.id === op.linkId);
      if (li < 0) throw new OpError("missing", `That link is no longer on "${item.title}".`);
      const before = links[li] as unknown as Obj;
      const next: Obj = { ...before };
      for (const [k, v] of Object.entries(op.set)) {
        if (v === null) delete next[k];
        else next[k] = v;
      }
      const updated = links.slice();
      updated[li] = next as unknown as Link;
      return {
        trip: replaceItem(trip, index, { ...item, links: updated }),
        inverse: [{ op: "link.update", itemId: op.itemId, linkId: op.linkId, set: inversePatch(before, op.set as Patch) } as Op],
      };
    }
    case "link.remove": {
      const { item, index } = findItem(trip, op.itemId);
      const links = item.links ?? [];
      const li = links.findIndex((l) => l.id === op.linkId);
      if (li < 0) throw new OpError("missing", `That link is no longer on "${item.title}".`);
      const rest = links.filter((l) => l.id !== op.linkId);
      const next: Item = { ...item, links: rest };
      if (!rest.length) delete next.links;
      return { trip: replaceItem(trip, index, next), inverse: [{ op: "link.add", itemId: op.itemId, link: links[li], index: li } as Op] };
    }
    case "check.add": {
      const { item, index } = findItem(trip, op.itemId);
      const list = item.checklist ?? [];
      if (list.some((c) => c.id === op.check.id)) throw new OpError("duplicate", "That checklist entry already exists.");
      return {
        trip: replaceItem(trip, index, { ...item, checklist: insertAt(list, op.check as CheckItem, op.index) }),
        inverse: [{ op: "check.remove", itemId: op.itemId, checkId: op.check.id }],
      };
    }
    case "check.set": {
      const { item, index } = findItem(trip, op.itemId);
      const list = item.checklist ?? [];
      const ci = list.findIndex((c) => c.id === op.checkId);
      if (ci < 0) throw new OpError("missing", `That checklist entry is no longer on "${item.title}".`);
      const before = list[ci];
      const after = { ...before, ...(op.text !== undefined ? { text: op.text } : {}), ...(op.done !== undefined ? { done: op.done } : {}) };
      const updated = list.slice();
      updated[ci] = after;
      return {
        trip: replaceItem(trip, index, { ...item, checklist: updated }),
        inverse: [
          {
            op: "check.set",
            itemId: op.itemId,
            checkId: op.checkId,
            ...(op.text !== undefined ? { text: before.text } : {}),
            ...(op.done !== undefined ? { done: before.done } : {}),
          },
        ],
      };
    }
    case "check.remove": {
      const { item, index } = findItem(trip, op.itemId);
      const list = item.checklist ?? [];
      const ci = list.findIndex((c) => c.id === op.checkId);
      if (ci < 0) throw new OpError("missing", `That checklist entry is no longer on "${item.title}".`);
      const rest = list.filter((c) => c.id !== op.checkId);
      const next: Item = { ...item, checklist: rest };
      if (!rest.length) delete next.checklist;
      return { trip: replaceItem(trip, index, next), inverse: [{ op: "check.add", itemId: op.itemId, check: list[ci], index: ci }] };
    }
    case "todo.add": {
      if (trip.todos.some((t) => t.id === op.todo.id)) throw new OpError("duplicate", "That to-do already exists.");
      return { trip: { ...trip, todos: insertAt(trip.todos, op.todo as Todo, op.index) }, inverse: [{ op: "todo.remove", id: op.todo.id }] };
    }
    case "todo.update": {
      const { todo, index } = findTodo(trip, op.id);
      const next: Obj = { ...todo };
      for (const [k, v] of Object.entries(op.set)) {
        if (v === null) delete next[k];
        else next[k] = v;
      }
      const todos = trip.todos.slice();
      todos[index] = next as unknown as Todo;
      return { trip: { ...trip, todos }, inverse: [{ op: "todo.update", id: op.id, set: inversePatch(todo as unknown as Obj, op.set as Patch) } as Op] };
    }
    case "todo.remove": {
      const { todo, index } = findTodo(trip, op.id);
      return { trip: { ...trip, todos: trip.todos.filter((t) => t.id !== op.id) }, inverse: [{ op: "todo.add", todo, index } as Op] };
    }
    case "pack.add": {
      const list = trip.packing ?? [];
      if (list.some((p) => p.id === op.entry.id)) throw new OpError("duplicate", "That's already on the packing list.");
      return { trip: { ...trip, packing: insertAt(list, op.entry as PackEntry, op.index) }, inverse: [{ op: "pack.remove", id: op.entry.id }] };
    }
    case "pack.update": {
      const { entry, index, list } = findPack(trip, op.id);
      const next: Obj = { ...entry };
      for (const [k, v] of Object.entries(op.set)) {
        if (v === null) delete next[k];
        else next[k] = v;
      }
      return {
        trip: replacePack(trip, list, index, next as unknown as PackEntry),
        inverse: [{ op: "pack.update", id: op.id, set: inversePatch(entry as unknown as Obj, op.set as Patch) } as Op],
      };
    }
    case "pack.claim": {
      const { entry, index, list } = findPack(trip, op.id);
      if (entry.kind !== "shared") throw new OpError("invalid", "Only things on the shared list need someone to bring them.");
      if (op.who && entry.assignee && entry.assignee !== op.who) throw new OpError("invalid", `${entry.assignee} is already bringing “${entry.text}”.`);
      const next: PackEntry = { ...entry };
      if (op.who) next.assignee = op.who;
      else delete next.assignee;
      return { trip: replacePack(trip, list, index, next), inverse: [{ op: "pack.claim", id: op.id, who: entry.assignee ?? null }] };
    }
    case "pack.check": {
      const { entry, index, list } = findPack(trip, op.id);
      if (entry.kind === "personal" && op.who !== entry.owner) throw new OpError("invalid", "Only its owner can tick something on their own list.");
      const before = entry.packedBy ?? [];
      const was = before.includes(op.who);
      const packedBy = op.packed ? (was ? before : [...before, op.who]) : before.filter((n) => n !== op.who);
      const next: PackEntry = { ...entry, packedBy };
      if (!packedBy.length) delete next.packedBy;
      return { trip: replacePack(trip, list, index, next), inverse: [{ op: "pack.check", id: op.id, who: op.who, packed: was }] };
    }
    case "pack.remove": {
      const { entry, index, list } = findPack(trip, op.id);
      const rest = list.filter((p) => p.id !== op.id);
      const next: Trip = { ...trip, packing: rest };
      if (!rest.length) delete next.packing;
      return { trip: next, inverse: [{ op: "pack.add", entry, index } as Op] };
    }
    case "estimate.add": {
      const list = trip.estimates ?? [];
      if (list.some(e => e.id === op.estimate.id)) throw new OpError("duplicate", "That estimate already exists.");
      return { trip: { ...trip, estimates: insertAt(list, op.estimate, op.index) }, inverse: [{ op: "estimate.remove", id: op.estimate.id }] };
    }
    case "estimate.update":
    case "estimate.remove": {
      const list = trip.estimates?.slice() ?? [];
      const index = list.findIndex(e => e.id === op.id);
      if (index < 0) throw new OpError("missing", "That estimate is no longer on the trip.");
      const estimate = list[index];
      if (op.op === "estimate.remove") {
        list.splice(index, 1);
        const next = { ...trip, estimates: list } as Trip;
        if (!list.length) delete next.estimates;
        return { trip: next, inverse: [{ op: "estimate.add", estimate, index }] };
      }
      list[index] = mergeOne(estimate, op.set) as typeof estimate;
      return { trip: { ...trip, estimates: list }, inverse: [{ op: "estimate.update", id: op.id, set: inversePatch(estimate, op.set, new Set()) }] };
    }
    case "trip.update": {
      const next: Obj = { ...trip };
      for (const [k, v] of Object.entries(op.set)) {
        const merged = TRIP_NESTED.has(k) && v !== null ? mergeOne(next[k] as Obj | undefined, v as Obj) : v;
        if (merged === null || merged === undefined) delete next[k];
        else next[k] = merged;
      }
      return { trip: next as unknown as Trip, inverse: [{ op: "trip.update", set: inversePatch(trip as unknown as Obj, op.set as Patch, TRIP_NESTED) } as Op] };
    }
    case "expense.add": {
      const list = trip.expenses ?? [];
      const { expense, expectedPayment } = op;
      if (list.some((e) => e.id === expense.id)) throw new OpError("duplicate", "That expense is already logged.");
      // Undo can restore a removed repayment after someone else recorded a replacement.
      const basis = expectedPayment ? expectedPayment.basis ?? "original" : expense.settlementBasis;
      const saved = basis ? checkedPayment(trip, expense, basis, expectedPayment) : expense;
      return { trip: withExpenses(trip, insertAt(list, saved, op.index)), inverse: [{ op: "expense.remove", id: expense.id }] };
    }
    case "expense.update": {
      const { expense, index, list } = findExpense(trip, op.id);
      if (expense.settlementBasis && ("amount" in op.set || "currency" in op.set || "paidBy" in op.set || "split" in op.set)) {
        throw new OpError("invalid", "To correct a repayment, remove it and record the corrected payment.");
      }
      const next: Obj = { ...expense };
      for (const [k, v] of Object.entries(op.set)) {
        if (v === null) delete next[k];
        else next[k] = v;
      }
      const updated = list.slice();
      updated[index] = next as unknown as Expense;
      return {
        trip: withExpenses(trip, updated),
        inverse: [{ op: "expense.update", id: op.id, set: inversePatch(expense as unknown as Obj, op.set as Patch) } as Op],
      };
    }
    case "expense.remove": {
      const { expense, index, list } = findExpense(trip, op.id);
      return { trip: withExpenses(trip, list.filter((e) => e.id !== op.id)), inverse: [{ op: "expense.add", expense, index } as Op] };
    }
    case "reaction.set": {
      if (op.vote === undefined && op.heart === undefined) throw new OpError("invalid", "Nothing to change.");
      const { item, index } = findItem(trip, op.itemId);
      const list = item.reactions ?? [];
      const ri = list.findIndex((r) => r.by === op.by);
      const before = ri < 0 ? undefined : list[ri];
      const vote = op.vote === undefined ? before?.vote : (op.vote ?? undefined);
      const heart = op.heart === undefined ? !!before?.heart : op.heart;
      const after: Reaction = { by: op.by, ...(vote ? { vote } : {}), ...(heart ? { heart: true as const } : {}) };
      const reactions = !vote && !heart ? list.filter((r) => r.by !== op.by) : ri < 0 ? [...list, after] : list.map((r, i) => (i === ri ? after : r));
      const next: Item = { ...item, reactions };
      if (!reactions.length) delete next.reactions;
      return {
        trip: replaceItem(trip, index, next),
        inverse: [
          {
            op: "reaction.set",
            itemId: op.itemId,
            by: op.by,
            ...(op.vote !== undefined ? { vote: before?.vote ?? null } : {}),
            ...(op.heart !== undefined ? { heart: !!before?.heart } : {}),
          },
        ],
      };
    }
    case "comment.add": {
      const { item, index } = findItem(trip, op.itemId);
      const list = item.comments ?? [];
      if (list.some((c) => c.id === op.comment.id)) throw new OpError("duplicate", "That comment is already there.");
      return {
        trip: replaceItem(trip, index, { ...item, comments: insertAt(list, op.comment as Comment, op.index) }),
        inverse: [{ op: "comment.remove", itemId: op.itemId, commentId: op.comment.id }],
      };
    }
    case "comment.update": {
      const { item, index } = findItem(trip, op.itemId);
      const list = item.comments ?? [];
      const ci = list.findIndex((c) => c.id === op.commentId);
      if (ci < 0) throw new OpError("missing", `That comment is no longer on "${item.title}".`);
      const before = list[ci] as unknown as Obj;
      const next: Obj = { ...before };
      for (const [k, v] of Object.entries(op.set)) {
        if (v === null) delete next[k];
        else next[k] = v;
      }
      const deleted = next.deletedAt !== undefined;
      if (deleted ? next.text !== "" : !next.text) throw new OpError("invalid", deleted ? "A deleted comment keeps no words." : "A comment needs some words.");
      const updated = list.slice();
      updated[ci] = next as unknown as Comment;
      return {
        trip: replaceItem(trip, index, { ...item, comments: updated }),
        inverse: [{ op: "comment.update", itemId: op.itemId, commentId: op.commentId, set: inversePatch(before, op.set as Patch) } as Op],
      };
    }
    case "comment.remove": {
      const { item, index } = findItem(trip, op.itemId);
      const list = item.comments ?? [];
      const ci = list.findIndex((c) => c.id === op.commentId);
      if (ci < 0) throw new OpError("missing", `That comment is no longer on "${item.title}".`);
      const rest = list.filter((c) => c.id !== op.commentId);
      const next: Item = { ...item, comments: rest };
      if (!rest.length) delete next.comments;
      return { trip: replaceItem(trip, index, next), inverse: [{ op: "comment.add", itemId: op.itemId, comment: list[ci], index: ci }] };
    }
  }
}

/** True when `op` deletes a booked item or moves its dates: those need a person to confirm. */
export function touchesBooked(trip: Trip, op: Op): Item | null {
  if (op.op !== "item.remove" && op.op !== "item.update") return null;
  const item = trip.items.find((i) => i.id === op.id);
  if (item?.booking?.state !== "booked") return null;
  if (op.op === "item.remove") return item;
  const s = op.set;
  const moved = (k: "start" | "end") => {
    if (!(k in s)) return false;
    const before = item[k] ?? null;
    const after = s[k] ?? null;
    if (JSON.stringify(before) === JSON.stringify(after)) return false;
    // Filling in a time nobody knew yet, on the same day, isn't moving the booking.
    if (before && after && before.date === after.date && !before.time && after.time) return false;
    return true;
  };
  return moved("start") || moved("end") ? item : null;
}

const quote = (t: string) => `“${t}”`;

const LINK_WORD: Record<Link["kind"], string> = {
  booking: "a booking link",
  website: "a website",
  maps: "a map link",
  tiktok: "a TikTok",
  instagram: "an Instagram post",
  youtube: "a YouTube video",
  article: "a link",
  other: "a link",
};

function describeUpdate(item: Item, set: Patch): string {
  const t = quote(item.title);
  const keys = Object.keys(set);
  if (keys.length === 1) {
    const [k] = keys;
    const v = set[k] as Obj | null;
    if (k === "title") return `renamed ${t} to ${quote(String(v))}`;
    if (k === "start" || k === "end") return v === null && k === "start" ? `moved ${t} to ideas` : `changed when ${t} is`;
    if (k === "booking") {
      if (v === null) return `cleared the booking on ${t}`;
      if (v.state === "booked") return `marked ${t} booked`;
      if (v.state === "todo") return `marked ${t} as needing booking`;
      if ("confirmation" in v) return `updated the confirmation for ${t}`;
      return `updated the booking for ${t}`;
    }
    if (k === "notes") return `edited the notes on ${t}`;
    if (k === "place") return `updated where ${t} is`;
    if (k === "contact") return `updated contact details for ${t}`;
    if (k === "who") return v === null ? `cleared who's on ${t}` : `put ${String(v)} on ${t}`;
    if (k === "maybe") return v ? `marked ${t} as maybe` : `confirmed ${t}`;
  }
  // Several at once (a booking read from a screenshot): say which parts changed.
  const WORDS: Record<string, string> = { title: "name", kind: "kind", start: "time", end: "time", place: "place", booking: "booking", contact: "contact", notes: "notes", who: "who's on it", maybe: "maybe", sleepsHere: "overnight", peakM: "summit" };
  const parts = [...new Set(keys.map((k) => WORDS[k] ?? k))];
  return `updated ${t}: ${parts.join(", ")}`;
}

/** One plain-language line for an op, from the trip as it was before the op. */
export function describeOp(before: Trip, op: Op): string {
  const itemTitle = (id: string) => quote(before.items.find((i) => i.id === id)?.title ?? "an item");
  switch (op.op) {
    case "item.add":
      return `added ${quote(op.item.title)}${op.item.start ? ` on ${formatDay(op.item.start.date)}` : " to ideas"}`;
    case "item.update": {
      const item = before.items.find((i) => i.id === op.id);
      return item ? describeUpdate(item, op.set as Patch) : "updated an item";
    }
    case "item.remove":
      return `removed ${itemTitle(op.id)}`;
    case "link.add":
      return `added ${LINK_WORD[op.link.kind]} to ${itemTitle(op.itemId)}`;
    case "link.update":
      return `updated a link on ${itemTitle(op.itemId)}`;
    case "link.remove":
      return `removed a link from ${itemTitle(op.itemId)}`;
    case "check.add":
      return `added ${quote(op.check.text)} to ${itemTitle(op.itemId)}`;
    case "check.set": {
      const text = before.items.find((i) => i.id === op.itemId)?.checklist?.find((c) => c.id === op.checkId)?.text ?? "an entry";
      if (op.done !== undefined) return `${op.done ? "ticked" : "unticked"} ${quote(text)}`;
      return `edited ${quote(text)}`;
    }
    case "check.remove":
      return `removed an entry from ${itemTitle(op.itemId)}`;
    case "todo.add":
      return `added the to-do ${quote(op.todo.text)}`;
    case "todo.update": {
      const text = before.todos.find((t) => t.id === op.id)?.text ?? "a to-do";
      if (op.set.done === true) return `finished ${quote(text)}`;
      if (op.set.done === false) return `reopened ${quote(text)}`;
      return `edited ${quote(text)}`;
    }
    case "todo.remove":
      return `removed the to-do ${quote(before.todos.find((t) => t.id === op.id)?.text ?? "")}`;
    // The history is the group's: what's on someone's own list never shows in it.
    case "pack.add":
      if (op.entry.kind === "personal") return "added to their own packing list";
      return op.entry.assignee ? `put ${op.entry.assignee} down to bring ${quote(op.entry.text)}` : `added ${quote(op.entry.text)} to the packing list`;
    case "pack.update": {
      const entry = before.packing?.find((p) => p.id === op.id);
      if (!entry) return "edited the packing list";
      if (op.set.kind === "personal") return `moved ${quote(entry.text)} to their own list`;
      if (entry.kind === "personal") return op.set.kind === "shared" ? `shared ${quote(op.set.text ?? entry.text)} with the group` : "edited their own packing list";
      const keys = Object.keys(op.set);
      if (keys.length === 1 && keys[0] === "assignee") return op.set.assignee ? `put ${op.set.assignee} down to bring ${quote(entry.text)}` : `took the bringer off ${quote(entry.text)}`;
      return `edited ${quote(entry.text)} on the packing list`;
    }
    case "pack.claim": {
      const text = quote(before.packing?.find((p) => p.id === op.id)?.text ?? "something");
      return op.who ? `put ${op.who} down to bring ${text}` : `cleared who's bringing ${text}`;
    }
    case "pack.check": {
      const entry = before.packing?.find((p) => p.id === op.id);
      if (!entry || entry.kind === "personal") return op.packed ? "packed something on their own list" : "unpacked something on their own list";
      return `${op.packed ? "packed" : "unpacked"} ${quote(entry.text)}`;
    }
    case "pack.remove": {
      const entry = before.packing?.find((p) => p.id === op.id);
      if (!entry || entry.kind === "personal") return "removed something from their own packing list";
      return `removed ${quote(entry.text)} from the packing list`;
    }
    case "estimate.add":
      return "added a budget estimate";
    case "estimate.update":
      return "updated a budget estimate";
    case "estimate.remove":
      return "removed a budget estimate";
    case "trip.update":
      if (Object.keys(op.set).every((k) => k === "essentials")) return op.set.essentials === null ? "cleared the trip essentials" : "updated the trip essentials";
      return "updated the trip details";
    case "expense.add":
      return describeExpense(op.expense as Expense);
    case "expense.update": {
      const e = before.expenses?.find((x) => x.id === op.id);
      return e?.settlement ? `edited ${payment(e)}` : `edited the expense ${quote(e?.title ?? "")}`;
    }
    case "expense.remove": {
      const e = before.expenses?.find((x) => x.id === op.id);
      if (!e) return "removed an expense";
      return e.settlement ? `removed ${payment(e)}` : `removed the expense ${quote(e.title)}`;
    }
    case "reaction.set": {
      const t = itemTitle(op.itemId);
      const parts: string[] = [];
      if (op.vote !== undefined) parts.push(op.vote === "in" ? `is in for ${t}` : op.vote === "maybe" ? `is a maybe for ${t}` : op.vote === "out" ? `passed on ${t}` : `took back their vote on ${t}`);
      if (op.heart !== undefined) parts.push(op.heart ? `hearted ${t}` : `took back their heart on ${t}`);
      return parts.join(" and ");
    }
    case "comment.add":
      return `commented on ${itemTitle(op.itemId)}`;
    case "comment.update":
      if (op.set.deletedAt) return `deleted a comment on ${itemTitle(op.itemId)}`;
      if (op.set.deletedAt === null) return `restored a comment on ${itemTitle(op.itemId)}`;
      return `edited a comment on ${itemTitle(op.itemId)}`;
    case "comment.remove":
      return `removed a comment from ${itemTitle(op.itemId)}`;
  }
}

const paidTo = (e: Expense) => (e.split.how === "equal" ? e.split.among : e.split.among.map((p) => p.name)).join(" and ");

/** "the payment from Ana to Ben". */
const payment = (e: Expense) => `the payment from ${e.paidBy} to ${paidTo(e)}`;

/** "logged “Dinner”, Q420 paid by Ana" or, for paying back, "recorded Ana paid Ben Q350". */
function describeExpense(e: Expense): string {
  const amount = formatMoney(e.amount, e.currency);
  if (e.settlement) return `recorded ${e.paidBy} paid ${paidTo(e)} ${amount}`;
  return `logged ${quote(e.title)}, ${amount} paid by ${e.paidBy}`;
}

/** Ids of items (and expenses) an op adds or changes, for highlighting and "Updated" markers. */
export function itemsTouched(op: Op): string[] {
  switch (op.op) {
    case "expense.add":
      return [op.expense.id];
    case "expense.update":
      return [op.id];
    case "item.add":
      return [op.item.id];
    case "item.update":
    case "item.remove":
      return [op.id];
    case "link.add":
    case "link.update":
    case "link.remove":
    case "check.add":
    case "check.set":
    case "check.remove":
    case "reaction.set":
    case "comment.add":
    case "comment.update":
    case "comment.remove":
      return [op.itemId];
    default:
      return [];
  }
}

