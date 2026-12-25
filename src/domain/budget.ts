import type { Estimate, PlanningRate, Trip } from "./types";
import { formatMinor, toMinor } from "./money";

export const sizing = (trip: Trip) => trip.plannedCount ?? Math.max(1, trip.people.length);
export const bases = {
  person: "per person",
  group: "whole group",
  vehicle: "per vehicle",
  day: "per day",
  "person-day": "per person per day",
  "room-night": "per room per night",
};
export function shares(minor: number, count: number) {
  return Array.from({ length: count }, (_, i) => Math.floor(minor / count) + (i < minor % count ? 1 : 0));
}
export function range(low: number, high: number, currency: string) {
  return formatMinor(low, currency) + (low === high ? "" : "–" + formatMinor(high, currency));
}
export function each(total: Pick<BudgetTotal, "low" | "high" | "currency">, count: number) {
  return range(Math.round(total.low / count), Math.round(total.high / count), total.currency);
}

export interface BudgetLine {
  quote: Estimate;
  low?: number;
  high?: number; // group minor units after any conversion, before opting out
  rate?: PlanningRate;
  participants: number;
  included?: string;
  booked: boolean;
}
export interface BudgetTotal {
  currency: string;
  low: number;
  high: number;
  paid: number;
  optionalLow: number;
  optionalHigh: number;
  lines: BudgetLine[];
  missing: number;
}

/** A linked, priced reservation replaces an allowance. A receipt is evidence of payment only.
 * Use the source precision for multiplication and round the group charge once. */
export function budget(trip: Trip, count = sizing(trip), choices: Record<string, number> = {}, convert = false): BudgetTotal[] {
  const home = trip.homeCurrency || trip.currency;
  const items = new Map(trip.items.map((i) => [i.id, i]));
  const totals = new Map<string, BudgetTotal>();
  function account(currency: string) {
    const rate =
      convert && currency !== home
        ? trip.planningFx?.find((r) => (r.from === currency && r.to === home) || (r.to === currency && r.from === home))
        : undefined;
    const dest = rate ? home : currency;
    let total = totals.get(dest);
    if (!total) {
      total = { currency: dest, low: 0, high: 0, paid: 0, optionalLow: 0, optionalHigh: 0, lines: [], missing: 0 };
      totals.set(dest, total);
    }
    return {
      total,
      rate,
      minor: (n: number) => toMinor(rate ? (rate.from === currency ? n * rate.rate : n / rate.rate) : n, dest),
    };
  }
  const estimated = trip.estimates ?? [];
  const quotes = new Map(estimated.map((e) => [e.id, e]));
  const booked = new Map<string, Estimate>();
  const group = (id?: string, bundle?: string) => {
    const ticket = bundle ?? (id ? items.get(id)?.journey?.bundleId : undefined);
    return ticket ? "bundle:" + ticket : id ? "item:" + id : undefined;
  };
  for (const i of trip.items) {
    if (i.stage === "cancelled" || !i.booking?.price || i.booking.state !== "booked") continue;
    const key = group(i.id)!;
    const { currency, amount } = i.booking.price;
    if (!booked.has(key))
      booked.set(key, {
        id: "booked_" + i.id,
        itemId: i.id,
        title: i.title,
        currency,
        low: amount,
        high: amount,
        basis: "group",
        optional: i.maybe,
      });
  }
  const used = new Map<string, string>();
  const eligible = new Set<string>();
  for (const original of [...estimated, ...booked.values()]) {
    if (original.itemId && items.get(original.itemId)?.stage === "cancelled") continue;
    const key = group(original.itemId, original.bundleId);
    const reservation = key && booked.get(key);
    const included = original.includedIn ? quotes.get(original.includedIn) : undefined;
    const duplicate = key && used.get(key);
    if (duplicate && original === reservation) continue;
    const replacement = reservation && !included && !duplicate;
    const quote = replacement
      ? { ...reservation, id: original.id, title: original.title, optional: original.optional, checkedOn: original.checkedOn }
      : original;
    const selected = quote.optional ? Math.max(0, Math.min(count, Math.floor(choices[quote.id] || 0))) : count;
    const participants = selected || (quote.optional ? 1 : count);
    const factor = (quote.quantity ?? 1) * (quote.basis === "person" || quote.basis === "person-day" ? participants : 1);
    const { total, rate, minor } = account(quote.currency);
    let low = quote.low === undefined ? undefined : minor(quote.low * factor);
    let high = quote.low === undefined ? undefined : minor((quote.high ?? quote.low) * factor);
    if (
      low !== undefined &&
      high !== undefined &&
      (!Number.isSafeInteger(total.low + low) || !Number.isSafeInteger(total.high + high))
    ) {
      low = high = undefined;
    }
    const covered = included?.title || duplicate || undefined;
    total.lines.push({ quote, rate, low, high, participants: selected, included: covered, booked: !!replacement });
    if (key && !duplicate) used.set(key, included?.title || quote.title);
    if (covered || !selected) continue;
    if (key) eligible.add(key);
    if (low === undefined || high === undefined || (original.includedIn && !included)) {
      total.missing++;
      continue;
    }
    total.low += low;
    total.high += high;
    if (quote.optional) {
      total.optionalLow += low;
      total.optionalHigh += high;
    }
  }
  for (const e of trip.expenses ?? []) {
    if (e.settlement || !e.itemId || !eligible.has(group(e.itemId)!)) continue;
    const { total, minor } = account(e.currency);
    const paid = total.paid + minor(e.amount);
    if (Number.isSafeInteger(paid)) total.paid = paid;
    else total.missing++;
  }
  return [...totals.values()].filter((t) => t.paid || t.lines.some((l) => !l.included));
}
