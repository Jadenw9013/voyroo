import "server-only";
import { ProposalSchema, projectProposal, type Proposal, type ProposalSettings } from "@/domain/pitch";
import type { FeedbackContext, ProposalReply } from "@/domain/proposal";
import { daysBetween, instantOf, isDate } from "@/domain/time";
import type { Trip } from "@/domain/types";

const unsafe = /(?:https?:\/\/|www\.|\S+@\S+\.\S+|\b(?:door ?code|passcode|pin code|confirmation (?:number|code)|booking ref|room assignment|pickup address)\b|\b\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,})/iu;
const currency = /(?:\p{Sc}\s*\d|\d\s*\p{Sc}|\b(?:usd|eur|gbp|cny|rmb|jpy|thb|cad|aud|hkd|inr)\s*\d|\d\s*(?:usd|eur|gbp|cny|rmb|jpy|thb|cad|aud|hkd|inr|dollars?|euros?|yuan|yen|baht)\b)/iu;
const clean = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/** Defense in depth after the shared projection. Never accept a browser-built
 * presentation, even on preview. All links and assets are local allowlisted
 * resources, and a private trip field copied into a label is still private. */
export function reviewedProjection(trip: Trip, settings: ProposalSettings): Proposal | null {
  const result = ProposalSchema.safeParse(projectProposal(trip, settings));
  if (!result.success) return null;
  const p = result.data;
  if (!["route", "wing", "lake", "volcano", "sunset"].includes(p.cover)) return null;
  if (p.deadline && (!p.deadline.tz || !p.deadline.time || instantOf(p.deadline, p.deadline.tz) === null)) return null;
  if (!settings.showBudget && p.budget !== undefined) return null;
  const labels = [p.title, p.summary, p.caveat, ...p.route, ...p.stops.flatMap(s => [s.title, s.city ?? ""]),
    ...(p.budget ?? []).flatMap(b => [b.note, ...b.lines.map(line => line.title)])].map(clean);
  if (labels.some(s => unsafe.test(s) || (!settings.showBudget && currency.test(s)))) return null;
  const privateText = [trip.notes, ...trip.items.flatMap(item => [
    item.place?.address, item.journey?.origin?.address, item.journey?.destination?.address,
    item.notes, item.booking?.confirmation, item.booking?.note, item.contact?.phone, item.contact?.email,
  ])].filter((s): s is string => !!s).map(clean).filter(s => s.length >= 5);
  const text = labels.join("\n");
  if (privateText.some(s => text.includes(s))) return null;
  return p;
}

export function contextLabel(p: Proposal, context: FeedbackContext): string | undefined {
  if (context.kind === "day") return isDate(context.id) && context.id >= p.startDate && context.id <= p.endDate ? context.id : undefined;
  if (context.kind === "item") return p.stops.find(s => s.id === context.id)?.title;
  return p.budget?.flatMap(b => b.lines).find(line => line.id === context.id)?.title;
}

// Stable IDs make label and copy edits cosmetic. A renamed stop with a new
// meaning, or a replacement stop, changes the commitment. Ignore single
// typos, punctuation, adjacent transpositions and capitalization.
function renamed(a: string, b: string) {
  const normalize = (s: string) => clean(s).replace(/[^\p{L}\p{N}]/gu, "");
  const left = normalize(a), right = normalize(b);
  if (left === right) return false;
  if (Math.abs(left.length - right.length) > 1) return true;
  let i = 0;
  while (left[i] === right[i]) i++;
  return !(left.slice(i + 1) === right.slice(i) || left.slice(i) === right.slice(i + 1)
    || left.slice(i + 1) === right.slice(i + 1)
    || (left[i] === right[i + 1] && left[i + 1] === right[i] && left.slice(i + 2) === right.slice(i + 2)));
}

type Price = NonNullable<Proposal["budget"]>[number]["lines"][number];
const priceSignature = (line: Price) =>
  JSON.stringify([line.id, line.itemId, line.currency, line.low, line.high, line.minPeople, line.groupRate]);

function sharedEstimate(p: Proposal) {
  return (p.budget ?? []).flatMap(b => {
    const fixed = b.lines.filter(line => !line.optional);
    if (!fixed.length && !b.low && !b.high) return [];
    return [JSON.stringify([b.currency, b.low, b.high, b.basis, ...fixed.map(priceSignature).sort()])];
  }).sort().join("|");
}

function optionalEstimates(p: Proposal) {
  const costs = new Map<string, string[]>();
  for (const group of p.budget ?? []) {
    for (const line of group.lines) {
      if (!line.optional) continue;
      // Unlinked estimates only affect legacy aggregate answers.
      const id = line.itemId ?? "";
      const lines = costs.get(id) ?? [];
      lines.push(priceSignature(line));
      costs.set(id, lines);
    }
  }
  return costs;
}
const stopSignature = (s: Proposal["stops"][number]) => [s.kind, s.date, s.endDate, s.time, s.endTime, s.overnight, s.optional, s.city].join("|");

export function proposalDiff(from: Proposal | null, to: Proposal) {
  const changes: string[] = [];
  let material = false;
  const updatedOptions = new Set<string>();
  if (from) {
    const dateChange = (label: string, a: string, b: string) => {
      const n = daysBetween(a, b);
      if (!n) return;
      changes.push(`${label} moved ${Math.abs(n)} day${Math.abs(n) === 1 ? "" : "s"} ${n > 0 ? "later" : "earlier"}`);
    };
    dateChange("Departure", from.startDate, to.startDate);
    dateChange("Return", from.endDate, to.endDate);
    const extra = to.ptoDays - from.ptoDays;
    if (extra) changes.push(`${Math.abs(extra)} ${extra > 0 ? "more" : "fewer"} weekday${Math.abs(extra) === 1 ? "" : "s"} off`);
    if (sharedEstimate(from) !== sharedEstimate(to)) changes.push("Shared estimate changed");
    if (from.route.length !== to.route.length || from.route.some((city, i) => renamed(city, to.route[i]))) changes.push("Route changed");
    const before = new Map(from.stops.map(s => [s.id, s])), after = new Map(to.stops.map(s => [s.id, s]));
    const labels = new Set<string>();
    for (const id of new Set([...before.keys(), ...after.keys()])) {
      const a = before.get(id), b = after.get(id);
      if (a && b && stopSignature(a) === stopSignature(b) && !renamed(a.title, b.title)) continue;
      if ((a?.optional ?? true) && (b?.optional ?? true)) updatedOptions.add(id);
      else labels.add(a?.overnight || b?.overnight || a?.kind === "stay" || b?.kind === "stay" ? "Overnight plans changed" : "Required activities changed");
    }
    changes.push(...labels);
    material = changes.length > 0;
    const earlier = optionalEstimates(from), latest = optionalEstimates(to);
    for (const id of new Set([...earlier.keys(), ...latest.keys()])) {
      if (earlier.get(id)?.sort().join("|") !== latest.get(id)?.sort().join("|")) updatedOptions.add(id);
    }
    if (updatedOptions.size) changes.push("Optional plans changed");
    if (JSON.stringify(from.deadline) !== JSON.stringify(to.deadline)) changes.push("Reply deadline changed");
    if (!changes.length && JSON.stringify(from) !== JSON.stringify(to)) changes.push("Presentation updated");
  }
  return {
    changes,
    affects(reply: ProposalReply) {
      if (reply.withdrawn || reply.answer.status === "out") return false;
      if (material || !updatedOptions.size) return material;
      const { shoot, activities } = reply.answer;
      if (shoot === "Yes" || shoot === "Maybe") return true;
      return Object.entries(activities ?? {}).some(([id, choice]) => choice !== "No" && updatedOptions.has(id));
    },
  };
}
