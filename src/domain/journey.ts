import { formatDuration, instantOf, wallTimeIssue } from "./time";
import type { Item, Place, Trip, When } from "./types";

export const isLeg = (item: Item) => item.kind === "flight" || item.kind === "transport";
export const isPlanned = (item: Item) => !item.maybe && !item.freeTime && item.stage !== "cancelled";
export const modeLabel = { flight: "Flight", train: "Train", van: "Van", car: "Car", bus: "Bus", boat: "Boat", walk: "Walk", other: "Transfer" };

/** Old flights have one arrival pin, old transfers one pickup. Never silently swap the two. */
export function endpoint(item: Item, part: "start" | "end"): Place | undefined {
  if (!isLeg(item)) return item.place;
  if (item.journey) return part === "start" ? item.journey.origin : item.journey.destination;
  return (item.kind === "flight") === (part === "end") ? item.place : undefined;
}

export function endpointName(item: Item, part: "start" | "end"): string {
  const p = endpoint(item, part);
  const terminal = part === "start" ? item.journey?.departureTerminal : item.journey?.arrivalTerminal;
  return [p?.name || p?.address, terminal].filter(Boolean).join(" · ");
}

/** Legacy flights have a single destination. Show it in the summary without using it for departure directions. */
export function rowPlace(item: Item, ending: boolean): string {
  const side = ending || (item.kind === "flight" && !item.journey) ? "end" : "start";
  return endpointName(item, side);
}

export function elapsedMinutes(start: When | null | undefined, end: When | null | undefined, tz: string): number | null {
  const a = instantOf(start, tz);
  const b = instantOf(end, tz);
  return a !== null && b !== null ? Math.round((b - a) / 60000) : null;
}

export function journeyDuration(item: Item, tz: string): string | null {
  const minutes = elapsedMinutes(item.start, item.end, tz);
  if (minutes !== null && minutes > 0) return formatDuration(minutes);
  const range = item.journey;
  if (!range?.durationMin) return null;
  return (range.durationMax && range.durationMax > range.durationMin)
    ? `${formatDuration(range.durationMin)}–${formatDuration(range.durationMax)}`
    : formatDuration(range.durationMin);
}

type Timed = { item: Item; at: number; end: number | null };
function scheduled(trip: Trip): Timed[] {
  return trip.items.flatMap((item) => {
    if (!isPlanned(item) || item.kind === "stay") return [];
    const at = instantOf(item.start, trip.tz);
    return at === null ? [] : [{ item, at, end: instantOf(item.end, trip.tz) }];
  }).sort((a, b) => a.at - b.at);
}

export interface Connection {
  from: Item;
  to: Item;
  minutes: number;
  warning?: string;
}

const station = (name: string) => name.normalize("NFKC").toLowerCase().replace(/\b(?:station|airport|railway)\b/g, "").replace(/[\s,.-]/g, "");

/** Review windows flag short connections. They are not carrier minimums or protection guarantees. */
export function connections(trip: Trip): Connection[] {
  const rows = scheduled(trip);
  const result: Connection[] = [];
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1];
    const from = prev.item;
    const to = rows[i].item;
    if (!isLeg(from) || !isLeg(to) || prev.end === null || prev.end > rows[i].at) continue;
    const minutes = Math.round((rows[i].at - prev.end) / 60000);
    if (minutes > 12 * 60 && to.journey?.afterId !== from.id) continue;
    const arrival = from.journey?.destination?.name;
    const departure = to.journey?.origin?.name;
    const reasons: string[] = [];
    if (arrival && departure && station(arrival) !== station(departure)) reasons.push(`Arrive at ${arrival}, depart from ${departure}. Check the transfer between them.`);
    const minimum = to.kind === "flight" ? 120 : to.journey?.mode === "train" ? 30 : 15;
    if (minutes < minimum) reasons.push(`Only ${minutes} min before departure. Check ${to.kind === "flight" ? "bags, security and boarding" : "pickup, exits and boarding"}.`);
    result.push({ from, to, minutes, ...(reasons.length ? { warning: reasons.join(" ") } : {}) });
  }
  return result;
}

export type ScheduleWarning = { itemId: string; otherId?: string; message: string };
export function scheduleWarnings(trip: Trip, transfers = connections(trip)): ScheduleWarning[] {
  const warnings: ScheduleWarning[] = [];
  for (const item of trip.items) {
    if (item.stage === "cancelled") continue;
    for (const when of [item.start, item.end, item.journey?.target, item.stay?.checkIn, item.stay?.checkOut]) {
      const message = wallTimeIssue(when, trip.tz);
      if (message) warnings.push({ itemId: item.id, message });
    }
    if (item.journey?.afterId && !trip.items.some((i) => i.id === item.journey?.afterId && isPlanned(i))) {
      warnings.push({ itemId: item.id, message: "The preceding leg is missing or optional. Check the pickup." });
    }
    const length = elapsedMinutes(item.start, item.end, trip.tz);
    if (length !== null && length < 0) warnings.push({ itemId: item.id, message: "This ends before it starts. Check the dates and local zones." });
  }
  // Track the longest concurrent event. A hotel stay never blocks a day's activities.
  let active: Timed | undefined;
  for (const row of scheduled(trip)) {
    if (active?.end != null && active.end > row.at) {
      warnings.push({ itemId: row.item.id, otherId: active.item.id, message: `Starts ${formatDuration((active.end - row.at) / 60000)} before ${active.item.title} ends.` });
    }
    if (row.end !== null && row.end > (active?.end ?? -Infinity)) active = row;
  }
  for (const { from, to, warning } of transfers) {
    if (warning) warnings.push({ itemId: to.id, otherId: from.id, message: warning });
  }
  return warnings;
}

// Trip snapshots are immutable. Share one schedule scan between all visible rows.
interface DayNotes { warnings: string[]; connection?: Connection }
const noteCache = new WeakMap<Trip, Map<string, DayNotes>>();
export function dayNotes(trip: Trip, id: string): DayNotes | undefined {
  let index = noteCache.get(trip);
  if (!index) {
    index = new Map();
    const transfers = connections(trip);
    for (const connection of transfers) index.set(connection.to.id, { connection, warnings: [] });
    for (const { itemId, message } of scheduleWarnings(trip, transfers)) {
      const prev = index.get(itemId) ?? { warnings: [] };
      prev.warnings.push(message);
      index.set(itemId, prev);
    }
    noteCache.set(trip, index);
  }
  return index.get(id);
}

/** Gaps between known commitments, never a claim to be free during an untimed pickup. */
export function gapBefore(prev: Item, next: Item, tz: string): number | null {
  if (!isPlanned(prev) || !isPlanned(next) || prev.kind === "stay" || next.kind === "stay" || !prev.end || prev.end.date !== next.start?.date) return null;
  const gap = elapsedMinutes(prev.end, next.start, tz);
  return gap !== null && gap >= 30 ? gap : null;
}

export function dayCity(trip: Trip, date: string): string {
  const cities = trip.items.filter((i) => i.start?.date === date && i.city && isPlanned(i)).map((i) => i.city!);
  if (cities.length) return [...new Set(cities)].join(" → ");
  // A travel day may only have named stations or airports. Keep the supplied
  // spelling and service order, without inventing a nearby city or a pin.
  const points = trip.items.flatMap((item) => {
    if (!isPlanned(item) || !item.journey) return [];
    return (["start", "end"] as const).flatMap((side) => {
      const when = item[side];
      const name = endpoint(item, side)?.name;
      if (when?.date !== date || !name) return [];
      return [{ name, at: instantOf(when, trip.tz) ?? Infinity }];
    });
  }).sort((a, b) => a.at - b.at);
  return points.filter((p, i) => p.name !== points[i - 1]?.name).map(p => p.name).join(" → ");
}
