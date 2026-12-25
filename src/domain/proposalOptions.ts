import { range } from "./budget";
import type { Proposal } from "./pitch";

/** Options and supplements are derived solely from the published snapshot.
 * Unpublished amounts and individual reservations never enter this view. */
export function optionalActivities(proposal: Proposal) {
  const prices = new Map<string, string[]>();
  for (const group of proposal.budget ?? []) {
    for (const line of group.lines) {
      if (!line.optional || !line.itemId) continue;
      const basis = line.groupRate ? " group total" : line.groupRate === false ? " each" : "";
      const rate = line.low === undefined || line.high === undefined
        ? "Price needed" : "+" + range(line.low, line.high, line.currency) + " " + line.currency + basis;
      const label = rate + (line.minPeople ? " · Minimum " + line.minPeople : "");
      const prior = prices.get(line.itemId) ?? [];
      prior.push(label);
      prices.set(line.itemId, prior);
    }
  }
  return proposal.stops.filter(s => s.optional).map(({ id, title, date }) => ({
    id, title, date, supplement: prices.get(id)?.join(" · ") ?? (proposal.budget ? "Price needed" : ""),
  }));
}
