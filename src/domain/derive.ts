import { endpointName, gapBefore, isLeg, isPlanned } from "./journey";
import { fromMinor, toMinor } from "./money";
import { addDays, dayRange, instantOf, todayIn } from "./time";
import type { Item, Money, Trip, When } from "./types";

/*
 * Everything worked out from the trip rather than stored: days, nights, what
 * a day looks like, what's next, what's left to book. Nothing here nags by
 * itself; screens decide what to show and when.
 */

export function tripDays(trip: Trip): string[] {
  let first = trip.startDate;
  let last = trip.endDate;
  for (const item of trip.items) {
    if (item.stage === "cancelled") continue;
    if (item.start?.date) {
      if (!first || item.start.date < first) first = item.start.date;
      if (!last || item.start.date > last) last = item.start.date;
    }
    if (item.end?.date) {
      if (!first || item.end.date < first) first = item.end.date;
      if (!last || item.end.date > last) last = item.end.date;
    }
  }
  return first && last ? dayRange(first, last) : [];
}

/** The nights: first day through the night before the day you go home. */
export function tripNights(trip: Trip): string[] {
  const days = tripDays(trip);
  return days.length > 1 ? days.slice(0, -1) : [];
}

const sleepsIn = (i: Item) => (i.kind === "stay" || i.sleepsHere === true && !isLeg(i)) && isPlanned(i);

/** A stay (or an overnight activity) covers the night of `date` by calendar date. */
function coversNight(i: Item, date: string): boolean {
  if (!i.start) return false;
  const from = i.start.date;
  const to = i.end?.date ?? addDays(from, 1);
  return from === to ? from === date : from <= date && date < to;
}

/** The booked dates determine coverage. A late physical arrival does not move the reservation. */
export function inTransit(i: Item, date: string, tz: string): boolean {
  if (!isLeg(i) || !isPlanned(i) || !i.start || i.journey?.overnight === false) return false;
  if (i.journey?.overnight || i.sleepsHere) return coversNight(i, date);
  if (!i.end || date < i.start.date || date >= i.end.date) return false;
  const a = instantOf(i.start, tz);
  const b = instantOf(i.end, tz);
  if (a === null || b === null || a >= b) return false;
  // A long overnight leg can cross the Date Line without ever crossing the
  // trip zone's midnight. Short hops just after midnight need an explicit choice.
  return (i.kind === "flight" || i.journey?.mode === "train" || i.journey?.mode === "boat" || i.journey?.mode === "bus")
    && b - a >= 4 * 3600_000;
}

export interface Night {
  date: string;
  coverage: "lodging" | "transit" | "missing";
  stay: Item | null;
}

export function nights(trip: Trip): Night[] {
  return tripNights(trip).map((date) => {
    const stay = stayOn(trip, date);
    return { date, coverage: !stay ? "missing" : isLeg(stay) ? "transit" : "lodging", stay };
  });
}

export function stayOn(trip: Trip, date: string): Item | null {
  return trip.items.find((i) => sleepsIn(i) && coversNight(i, date))
    ?? trip.items.find((i) => inTransit(i, date, trip.tz)) ?? null;
}

/** Which night of a stay this is: "night 2 of 3". */
export function nightOf(stay: Item, date: string): { night: number; of: number } | null {
  if (!stay.start) return null;
  const from = stay.start.date;
  const to = stay.end?.date ?? addDays(from, 1);
  const of = Math.max(1, dayRange(from, addDays(to, -1)).length);
  const night = dayRange(from, date).length;
  return night >= 1 && night <= of ? { night, of } : null;
}

// ---------------------------------------------------------------------------
// A day

export type RowPart = "start" | "end";

export interface Row {
  key: string;
  item: Item;
  /** "end" rows are checkouts, arrivals and multi-day returns. */
  part: RowPart;
  when: When;
  /** Epoch ms, or null when only the day is known. */
  at: number | null;
  gapMinutes?: number;
}

/** "Check out", "Land", "Back from"; null for a plain start row. */
export function rowVerb(row: Row): string | null {
  if (row.part === "start") return row.item.kind === "stay" ? "Check in" : null;
  if (row.item.kind === "stay") return "Check out";
  if (row.item.kind === "flight") return "Land";
  return row.item.kind === "transport" ? "Arrive" : "Back from";
}

/** An arrival names the destination instead of repeating the full outbound route. */
export function rowTitle(row: Row): string {
  const verb = rowVerb(row);
  if (!verb) return row.item.title;
  const arrival = row.part === "end" && row.item.journey && endpointName(row.item, "end");
  return `${verb}: ${arrival || row.item.title}`;
}

/** Everything on a day: timed rows in chronological order (taking time zones into account), then untimed ones. */
export function dayRows(trip: Trip, date: string): Row[] {
  const rows = itineraryRows(trip, date);
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.part !== "start" || row.item.journey?.afterId) continue;
    const gap = gapBefore(rows[i - 1].item, row.item, trip.tz);
    if (gap !== null && !(isLeg(rows[i - 1].item) && isLeg(row.item))) row.gapMinutes = gap;
  }
  return rows;
}

function itineraryRows(trip: Trip, date?: string): Row[] {
  const rows: Row[] = [];
  for (const item of trip.items) {
    if (!item.start || item.stage === "cancelled") continue;
    const start = item.stay?.checkIn ?? item.start;
    const end = item.stay?.checkOut ?? item.end;
    if (!date || start.date === date) rows.push({ key: `${item.id}:start`, item, part: "start", when: start, at: instantOf(start, trip.tz) });
    if (end && (!date || end.date === date) && (end.date !== start.date || isLeg(item) || item.kind === "stay") && item.kind !== "food") {
      rows.push({ key: `${item.id}:end`, item, part: "end", when: end, at: instantOf(end, trip.tz) });
    }
  }
  // After-arrival pickups have a known relative order, never an invented clock time.
  const anchors = new Map(rows.filter((row) => row.part === "end").map((row) => [row.item.id, row.at]));
  const order = (r: Row) => r.at ?? (r.item.journey?.afterId ? anchors.get(r.item.journey.afterId) : null) ?? null;
  return rows.sort((a, b) => {
    const left = order(a);
    const right = order(b);
    if (left !== null && right !== null) return left - right || Number(a.at === null) - Number(b.at === null) || Number(a.part === "start") - Number(b.part === "start");
    if (left !== null) return -1;
    if (right !== null) return 1;
    // Untimed: checkouts first, check-ins last, the rest by title.
    const rank = (r: Row) => (r.part === "end" ? 0 : r.item.kind === "stay" ? 2 : 1);
    return rank(a) - rank(b) || a.item.title.localeCompare(b.item.title);
  });
}

/** Items with no day yet: saved ideas. */
export function ideas(trip: Trip): Item[] {
  return trip.items.filter((i) => !i.start && i.stage !== "cancelled");
}

// ---------------------------------------------------------------------------
// Now and next

export interface NowNext {
  /** Happening right now (started, not yet ended). */
  now: Row | null;
  /** The next scheduled time, including across midnight or a free day. */
  next: Row | null;
  /** Minutes until `next` starts. */
  minutesToNext: number | null;
}

export function nowNext(trip: Trip, nowMs: number): NowNext {
  // Use instants rather than local calendar order for flights across time zones.
  const rows = itineraryRows(trip).filter((r) => r.at !== null && isPlanned(r.item));
  let now: Row | null = null;
  for (const r of rows) {
    if (r.part !== "start" || r.at! > nowMs) continue;
    const end = r.item.end ? instantOf(r.item.end, trip.tz) : null;
    if (end !== null && end > nowMs && r.item.kind !== "stay") now = r;
  }
  const next = rows.find((r) => r.at! > nowMs && r !== now) ?? null;
  return { now, next, minutesToNext: next ? Math.round((next.at! - nowMs) / 60_000) : null };
}

/** Retain just the exceptional instants in the trip index for Home and older clients. */
export interface TravelWindow {
  startsAt?: number;
  endsAt?: number;
}

export function travelWindow(trip: Trip): TravelWindow {
  let startsAt: number | undefined;
  let endsAt: number | undefined;
  for (const item of trip.items) {
    if (!isPlanned(item)) continue;
    const start = instantOf(item.start, trip.tz);
    const end = instantOf(item.end, trip.tz);
    if (start !== null && item.start?.date === trip.startDate && todayIn(trip.tz, start) < trip.startDate) startsAt = Math.min(startsAt ?? Infinity, start);
    if (end !== null && item.end?.date === trip.endDate && todayIn(trip.tz, end) > trip.endDate) endsAt = Math.max(endsAt ?? -Infinity, end);
  }
  return { ...(startsAt !== undefined ? { startsAt } : {}), ...(endsAt !== undefined ? { endsAt } : {}) };
}

export function calendarDay(trip: Pick<Trip, "startDate" | "endDate"> & { tz?: string }, nowMs: number, window: TravelWindow): string {
  const day = todayIn(trip.tz ?? "UTC", nowMs);
  if (day < trip.startDate && window.startsAt !== undefined && nowMs >= window.startsAt) return trip.startDate;
  if (day > trip.endDate && window.endsAt !== undefined && nowMs <= window.endsAt) return trip.endDate;
  return day;
}

export function tripToday(trip: Trip, nowMs: number): string {
  return calendarDay(trip, nowMs, travelWindow(trip));
}

export function initialDay(trip: Trip, nowMs: number): string {
  const today = tripToday(trip, nowMs);
  if (today < trip.startDate || today > trip.endDate) return trip.startDate;
  return today;
}

export type Phase = "before" | "during" | "after";

export function phase(trip: Trip, nowMs: number): Phase {
  const today = tripToday(trip, nowMs);
  if (today < trip.startDate) return "before";
  if (today > trip.endDate) return "after";
  return "during";
}

// ---------------------------------------------------------------------------
// Things to sort out

/** Items someone said need booking, soonest first; ideas last. */
export function toBook(trip: Trip): Item[] {
  return trip.items
    .filter((i) => i.booking?.state === "todo" && i.stage !== "cancelled")
    .sort((a, b) => (a.start?.date ?? "9999").localeCompare(b.start?.date ?? "9999") || a.title.localeCompare(b.title));
}

export type Missing =
  | { kind: "nights"; from: string; to: string; count: number }
  | { kind: "flight-home" };

/** Nights with nowhere to sleep (runs merged), and the flight home if there's a flight out but none back. */
export function missing(trip: Trip): Missing[] {
  const out: Missing[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length) out.push({ kind: "nights", from: run[0], to: run[run.length - 1], count: run.length });
    run = [];
  };
  for (const n of nights(trip)) {
    if (n.stay) flush();
    else run.push(n.date);
  }
  flush();

  const flights = trip.items.filter((i) => i.kind === "flight" && isPlanned(i));
  const out_ = flights.some((f) => f.start && f.start.date <= trip.startDate);
  const back = flights.some((f) => f.start && f.start.date >= addDays(trip.endDate, -1));
  if (out_ && !back) out.push({ kind: "flight-home" });
  return out;
}

/** Booked and quoted prices, added up per currency. */
export function costs(trip: Trip): { currency: string; booked: number; toBook: number }[] {
  const by = new Map<string, { booked: number; toBook: number }>();
  const tickets = new Set<string>();
  const confirmed = new Set(trip.items.filter((i) => i.stage !== "cancelled" && i.booking?.state === "booked" && i.booking.price).map((i) => i.journey?.bundleId));
  for (const i of trip.items) {
    if (i.stage === "cancelled") continue;
    const p: Money | undefined = i.booking?.price;
    if (!p) continue;
    const ticket = i.journey?.bundleId;
    if (ticket && (tickets.has(ticket) || (confirmed.has(ticket) && i.booking?.state !== 'booked'))) continue;
    if (ticket) tickets.add(ticket);
    const row = by.get(p.currency) ?? { booked: 0, toBook: 0 };
    if (i.booking!.state === "booked") row.booked += toMinor(p.amount, p.currency);
    else row.toBook += toMinor(p.amount, p.currency);
    by.set(p.currency, row);
  }
  return [...by].map(([currency, v]) => ({ currency, booked: fromMinor(v.booked, currency), toBook: fromMinor(v.toBook, currency) }));
}
