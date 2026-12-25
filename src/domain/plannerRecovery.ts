import { reviewPlan } from "./planImport";
import type { PlannerDraft, PlannerSnapshot } from "./planner";

import { looksLikeItinerary } from "./plannerInput";

// Older clients may have sent a paste as a planning message. Rebuild the
// source ledger independently of the wire draft, with one match per fact.
// Never "repair" by appending model items alongside deterministic rows.
export function plannerRecovery(messages: PlannerSnapshot["messages"], draft: PlannerDraft | null) {
  const message = messages.findLastIndex(m => m.role === "user" && looksLikeItinerary(m.content));
  if (message < 0) return;
  const source = messages[message].content;
  const review = reviewPlan(source, { startDate: draft?.startDate || new Date().toISOString().slice(0,10), items: [] });
  const remaining = [...(draft?.items ?? [])];
  const missing = new Set<string>(), training = new Set<string>();
  let count = 0;
  for (const row of review.rows) {
    if (row.duplicate) continue;
    // A lean model item cannot represent a price, prep task or room plan.
    const index = row.task || row.cost || row.extra?.stay ? -1 : remaining.findIndex(item =>
      (item.start?.date || "") === row.date && (item.start?.time || "") === row.time &&
      (item.end?.date || "") === row.endDate && (item.end?.time || "") === row.endTime &&
      (!row.tz || item.start?.tz === row.tz) && (!row.endTz || item.end?.tz === row.endTz) &&
      (row.extra?.journey?.service ? item.title.includes(row.extra.journey.service) : item.title.toLowerCase().trim() === row.title.toLowerCase().trim()));
    if (index >= 0) { remaining.splice(index, 1); continue; }
    count++;
    if (!row.cost && !row.task && row.date) missing.add(row.date);
    if (!row.task && row.date && /training|practice/i.test(row.title)) training.add(row.date);
  }
  if (!count && !review.overflow) return;
  const dates = [...(training.size ? training : missing)];
  const messageText = review.overflow || (training.size
    ? `We found ${training.size === 2 ? "two" : training.size} training date${training.size === 1 ? "" : "s"} missing from the draft.`
    : `We found ${count} source detail${count === 1 ? "" : "s"} missing from the draft.`);
  return { message, dates, count, messageText };
}
