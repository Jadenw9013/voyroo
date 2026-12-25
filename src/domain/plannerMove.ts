import { instantOf, localParts, wallInstants } from "./time";
import type { Item, Trip, When } from "./types";

const amount = new Map([["an",1], ["a",1], ["one",1], ["two",2], ["three",3], ["half an",0.5]]);
const focused = /^(?:please\s+)?(?:move|shift|reschedule)\s+(?:(?:only|just)\s+)?(?:the\s+)?(.{2,90}?)\s+(?:by\s+)?(\d{1,3}|half an|an?|one|two|three)\s*(hours?|hrs?|minutes?|mins?)\s+(earlier|later)(?:\s+please)?[.!]?$/i;

function shift(value: When, tripTz: string, delta: number): When | null {
  const at = instantOf(value, tripTz);
  if (at === null) return null;
  const target = at + delta * 60_000;
  const when: When = { ...localParts(target, value.tz || tripTz), ...(value.tz && { tz: value.tz }) };
  const instants = wallInstants(when, tripTz);
  if (instants.length > 1) when.fold = instants[0] === target ? "earlier" : "later";
  return when;
}

// A narrow, unambiguous edit is an endpoint patch, never a regenerated draft.
// Fall back to conversation only when the request is outside this grammar.
export function focusedMove(text: string, trip: Pick<Trip, "tz" | "items" | "startDate" | "endDate">) {
  const match = text.trim().toLowerCase().match(focused);
  if (!match) return null;
  const [, subject, count, units, direction] = match;
  const minutes = (amount.get(count) ?? +count) * (/^h/.test(units) ? 60 : 1);
  if (!minutes || minutes > 1440) return { error: "Choose a time shift between one minute and one day." };
  const delta = minutes * (direction === "earlier" ? -1 : 1);
  const candidates = trip.items.filter(item => !item.freeTime && item.stage !== "cancelled" &&
    (item.title.toLowerCase().includes(subject) || /^(photo ?shoot|shoot|portraits?|portrait session)$/.test(subject) && /\b(portraits?|photoshoot|photo shoot|photo session)\b/i.test(item.title)));
  if (candidates.length !== 1) return { error: candidates.length ? "Which day and activity do you mean? I found more than one match." : "I couldn’t find a unique activity with this name. Please use its title." };
  const item: Item = candidates[0];
  const start = item.start && shift(item.start, trip.tz, delta);
  const end = item.end && shift(item.end, trip.tz, delta);
  if (!start || item.end && !end) return { error: "I need an unambiguous time for the activity before moving it." };
  if (start.date < trip.startDate || start.date > trip.endDate || end && end.date > trip.endDate) return { error: "That move would put the activity outside the trip dates." };
  return { item, op: { op: "item.update" as const, id: item.id, set: { start, ...(end && { end }) } } };
}
