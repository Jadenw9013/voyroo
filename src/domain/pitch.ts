import { z } from "zod";
import { budget, sizing } from "./budget";
import { Id, WhenSchema } from "./schema";
import { daysBetween, isDate, isTime } from "./time";
import type { Trip } from "./types";

export const covers = {
  route: { title: "Route & dates", src: "" },
  wing: { title: "From the air", src: "/flight-sunset-wing.jpg" },
  lake: { title: "Lake Atitlán", src: "/lake-atitlan-hero.jpg" },
  volcano: { title: "Guatemala at night", src: "/volcano-sidebar-night.jpg" },
  sunset: { title: "Guatemala at sunset", src: "/guatemala-hero-sunset.jpg" },
};
export const questionLabels = {
  pto: "Dates and time off",
  budget: "Budget comfort",
  sharing: "Sharing a room or bed",
  training: "Training days",
  shoot: "Optional activity",
  note: "Private question",
};
const headline = z.string().trim().min(1).max(200);
const copy = z.string().trim().max(400);
const ids = z
  .array(Id)
  .max(500)
  .refine((a) => new Set(a).size === a.length);
const common = {
  title: headline,
  summary: copy,
  caveat: copy,
  cover: z.enum(["route", "wing", "lake", "volcano", "sunset"]),
  focus: z.number().int().min(0).max(100),
  deadline: WhenSchema.optional(),
  questions: z
    .array(z.enum(["pto", "budget", "sharing", "training", "shoot", "note"]))
    .max(6)
    .refine((a) => new Set(a).size === a.length),
  ptoDays: z.number().int().min(0).max(3660),
  inferredPto: z.boolean().optional(),
  route: z.array(headline).max(100),
};
export const ProposalSettingsSchema = z
  .object({
    ...common,
    showBudget: z.boolean(),
    highlightIds: ids,
    optionalIds: ids,
    stops: z
      .array(z.object({ id: Id, title: headline }).strict())
      .max(500)
      .refine((a) => new Set(a.map((i) => i.id)).size === a.length),
  })
  .strict();
export type ProposalSettings = z.infer<typeof ProposalSettingsSchema>;
const date = z.string().refine(isDate);
const time = z.string().refine(isTime);
const currency = z.string().regex(/^[A-Z]{3}$/);
const amount = z.number().int().nonnegative().safe();
const price = z
  .object({
    id: Id,
    title: headline,
    low: amount.optional(),
    high: amount.optional(),
    currency,
    optional: z.boolean(),
    itemId: Id.optional(),
    minPeople: z.number().int().positive().optional(),
    groupRate: z.boolean().optional(),
  })
  .strict();
export const ProposalSchema = z
  .object({
    ...common,
    startDate: date,
    endDate: date,
    plannedCount: z.number().int().positive().optional(),
    highlights: ids,
    stops: z
      .array(
        z
          .object({
            id: Id,
            title: headline,
            date: date.optional(),
            endDate: date.optional(),
            time: time.optional(),
            endTime: time.optional(),
            kind: headline,
            optional: z.boolean(),
            overnight: z.boolean().optional(),
            city: headline.optional(),
          })
          .strict(),
      )
      .max(500),
    budget: z
      .array(
        z
          .object({
            currency,
            low: amount,
            high: amount,
            basis: z.number().int().positive(),
            note: copy,
            checkedOn: date.optional(),
            lines: z.array(price).max(1000),
          })
          .strict(),
      )
      .max(1000)
      .optional(),
  })
  .strict();
export type Proposal = z.infer<typeof ProposalSchema>;

// Labels are editable before preview. Never seed copy with raw excerpts, addresses or free-form notes.
const privatePattern =
  /(?:\b(?:costs?|price|fee|quote|deposit|budget|total)\s*(?:of|is|:|=)?\s*\d|\d[\d,.]*(?:\s*[-–]\s*\d[\d,.]*)?\s*(?:each|per\s+(?:person|guest|night)|p\.?p\.?\b|\/(?:night|guest|person))|https?:|www\.|@|\p{Sc}|\b(?:USD|CNY|RMB|JPY|EUR|GBP|THB|CAD|HKD|INR|dollars?|yuan|yen|baht|passcode|confirmation|password|door code|gate code|booking ref|room assignment|receipt|phone|pickup address)\b|\d{5,}|\d+\s+[^,]+\b(?:street|avenue|road|boulevard|lane|st|rd|ave)\b|\d+\.\d{4,})/iu;
function labelFor(trip: Trip) {
  const words = (s: string) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .filter(Boolean);
  const names = new Set(trip.people.flatMap(words));
  const secrets = trip.items
    .flatMap((i) => [i.booking?.confirmation, i.place?.address, i.journey?.pickup, i.contact?.phone, i.notes])
    .filter((s): s is string => !!s && s.length >= 4)
    .map((s) => s.toLowerCase());
  return (label: string, fallback: string) => {
    const value = label.normalize("NFKC").replace(/\s+/g, " ").trim();
    const lower = value.toLowerCase();
    return !value ||
      privatePattern.test(value) ||
      words(lower).some((n) => names.has(n)) ||
      secrets.some((s) => lower.includes(s))
      ? fallback
      : value;
  };
}
export function weekdays(trip: Pick<Trip, "startDate" | "endDate">) {
  const n = daysBetween(trip.startDate, trip.endDate) + 1;
  const first = new Date(trip.startDate + "T12:00Z").getUTCDay();
  return Math.floor(n / 7) * 5 + Array.from({ length: n % 7 }, (_, i) => (first + i) % 7).filter((d) => d > 0 && d < 6).length;
}
export function defaultProposalSettings(trip: Trip): ProposalSettings {
  const label = labelFor(trip);
  const route = (trip.route?.length ? trip.route : [trip.destination]).map((s) => label(s, "")).filter(Boolean);
  const visible = trip.items
    .filter((i) => i.stage !== "cancelled" && (i.start || i.maybe))
    .sort((a, b) =>
      ((a.start?.date || "z") + (a.start?.time || "")).localeCompare((b.start?.date || "z") + (b.start?.time || "")),
    );
  const stops = visible.map((i) => ({
    id: i.id,
    title:
      i.kind === "stay"
        ? "Overnight stay"
        : i.freeTime
          ? "Free time"
          : i.kind === "transport" && i.journey?.pickup
            ? "Group transfer"
            : label(
                i.title.replace(/^./u, (c) => c.toLocaleUpperCase("en")),
                i.kind === "flight" ? "Flight" : i.kind === "transport" ? "Transfer" : "Group activity",
              ),
  }));
  const activities = visible.filter(
    (i) =>
      !i.freeTime &&
      i.kind === "activity" &&
      !i.maybe &&
      !/^(?:meet(?: at| the)?|collect|arrive|check[ -]?in|pick[ -]?up|transfer|bags?|departure|drive|return)\b/i.test(i.title),
  );
  const days = new Set<string>();
  const highlights = activities.filter((i) => i.start && !days.has(i.start.date) && days.add(i.start.date)).slice(0, 12);
  const possible = visible.filter((i) => i.maybe).map((i) => i.id);
  const stay = visible.find(
    (i) => i.kind === "stay" && (i.stay?.requestedBeds || i.stage === "requested") && i.booking?.state !== "booked",
  );
  const training = activities.some((i) => /\b(training|practice|workshop|class)\b/i.test(i.title));
  return {
    title: label(trip.name, route[0] || "Our trip"),
    summary: [...new Set(highlights.map((h) => stops.find((s) => s.id === h.id)!.title))].slice(0, 3).join(" · ").slice(0, 400),
    caveat: stay
      ? stay.stay?.requestedBeds
        ? /\bdorm(?:itory)?\b/i.test([stay.title, stay.stay.unit, stay.notes].join(" "))
          ? "The dorm beds still need written approval."
          : "The requested beds still need written approval."
        : "We’re waiting for the accommodation quote."
      : "",
    route,
    ptoDays: trip.ptoDays ?? weekdays(trip),
    inferredPto: trip.ptoDays === undefined,
    cover: /guatemala/i.test(trip.destination) ? "lake" : visible.some((i) => i.kind === "flight") ? "wing" : "route",
    focus: 50,
    highlightIds: highlights.map((i) => i.id),
    optionalIds: possible,
    showBudget: false,
    stops,
    questions: [
      "pto",
      "budget",
      "sharing",
      ...(training ? ["training" as const] : []),
      ...(possible.length ? ["shoot" as const] : []),
      "note",
    ],
  };
}

// Stable, non-authorizing references keep internal source IDs (which can contain names) out of guest views.
function reference(key: string) {
  let a = 2166136261,
    b = 5381;
  for (const c of key) {
    a = Math.imul(a ^ c.charCodeAt(0), 16777619);
    b = Math.imul(b, 33) ^ c.charCodeAt(0);
  }
  return "r" + (a >>> 0).toString(36) + "_" + (b >>> 0).toString(36);
}
export function projectProposal(trip: Trip, settings: ProposalSettings): Proposal {
  const label = labelFor(trip);
  const { title, summary, caveat, cover, focus, deadline, questions, route, ptoDays, inferredPto } = settings;
  const items = new Map(trip.items.map((i) => [i.id, i]));
  const stops: Proposal["stops"] = settings.stops.flatMap((s) => {
    const i = items.get(s.id);
    if (!i || i.stage === "cancelled") return [];
    return [
      {
        id: reference(s.id),
        title: label(s.title, "Group activity"),
        kind: i.kind,
        optional: settings.optionalIds.includes(s.id),
        ...(i.start && { date: i.start.date, time: i.start.time }),
        ...(i.end && { endDate: i.end.date, endTime: i.end.time }),
        ...(i.journey?.overnight && { overnight: true }),
        ...(i.city && label(i.city, "") && { city: label(i.city, "") }),
      },
    ];
  });
  const highlights = settings.highlightIds.map(reference).filter((id) => stops.some((s) => s.id === id));
  const proposal: Proposal = {
    title: label(title, "Our trip"),
    summary: label(summary, ""),
    caveat: label(caveat, ""),
    cover,
    focus,
    deadline,
    questions,
    route: route.map((s) => label(s, "")).filter(Boolean),
    startDate: trip.startDate,
    endDate: trip.endDate,
    ptoDays,
    inferredPto,
    ...(trip.plannedCount && { plannedCount: trip.plannedCount }),
    highlights,
    stops,
  };
  if (settings.showBudget) {
    const count = sizing(trip);
    // Only opt-in estimates. Exclude actual reservation amounts, deposits, receipts and unreviewed costs.
    const estimates = trip.estimates
      ?.filter((e) => !e.itemId || stops.some((s) => s.id === reference(e.itemId!)))
      .map((e) => (e.itemId ? { ...e, optional: settings.optionalIds.includes(e.itemId) } : e));
    const source = { ...trip, estimates, expenses: [], items: trip.items.map((i) => ({ ...i, booking: undefined })) };
    proposal.budget = budget(source, count).map((t) => {
      const lines = t.lines.filter((l) => !l.included);
      const checked = lines
        .map((l) => l.quote.checkedOn)
        .filter((v): v is string => !!v)
        .sort();
      return {
        currency: t.currency,
        low: t.low,
        high: t.high,
        basis: count,
        note: [t.missing ? "Some prices still need confirmation." : "", label(trip.exclusions ?? "", "")]
          .filter(Boolean)
          .join(" ")
          .slice(0, 400),
        ...(checked.length === lines.length && { checkedOn: checked[0] }),
        lines: lines.map(({ quote: q, low, high }) => ({
          id: reference("cost:" + q.id),
          title: label(q.title, "Travel allowance"),
          currency: q.currency,
          optional: !!q.optional,
          ...(q.itemId && { itemId: reference(q.itemId) }),
          ...(q.minPeople && { minPeople: q.minPeople }),
          ...(q.optional && { groupRate: q.basis !== "person" && q.basis !== "person-day" }),
          ...(low !== undefined &&
            high !== undefined && {
              low: Math.round(low / (q.optional ? 1 : count)),
              high: Math.round(high / (q.optional ? 1 : count)),
            }),
        })),
      };
    });
  }
  return proposal;
}
