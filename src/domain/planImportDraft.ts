import { z } from "zod";
import { scrubPlannerText } from "./plannerInput";
import { IMPORT_LIMIT, IMPORT_ROWS, type ImportReview } from "./planImport";
import { EstimateSchema, Id, ItemKindSchema, ItemSchema, PlanningRateSchema, TodoSchema } from "./schema";

// Unlike the final create schema, the editing format permits empty titles,
// bad dates and unfinished prices. A draft is never evidence of a valid trip.
const text = z.string().max(IMPORT_LIMIT);
const title = z.string().max(2000);
const row = z.object({
  line: z.number().int().positive(), excerpt: text, key: Id, category: z.enum(["Schedule", "Costs", "Preparation", "Ideas"]),
  title: text, kind: ItemKindSchema, date: title, time: title, endDate: title, endTime: title,
  tz: title.optional(), endTz: title.optional(), booking: z.enum(["none", "todo", "booked"]), confirmation: text,
  notes: text, selected: z.boolean(), duplicate: z.boolean().optional(), match: Id.optional(), warning: title.optional(),
  fold: z.enum(["earlier", "later"]).optional(), endFold: z.enum(["earlier", "later"]).optional(),
  extra: ItemSchema.pick({ journey: true, city: true, stay: true, stage: true, freeTime: true, maybe: true, place: true, links: true, sleepsHere: true }).optional(),
  task: TodoSchema.extend({ text }).optional(),
  cost: z.object({ ...EstimateSchema.shape, title: text, currency: title, low: z.number().optional(), high: z.number().optional() }).optional(),
});
const review: z.ZodType<ImportReview> = z.object({
  facts: z.object({
    name: title, destination: title, startDate: title, endDate: title, tz: title,
    currency: title, homeCurrency: title.optional(), plannedCount: z.number().optional(), ptoDays: z.number().optional(),
    route: z.array(title).max(100).optional(), exclusions: text.optional(), planningFx: z.array(PlanningRateSchema).max(100).optional(),
  }),
  approvedDetails: z.array(Id).max(5).optional(),
  rows: z.array(row).max(IMPORT_ROWS),
  context: z.array(z.object({ line: z.number(), excerpt: text, kind: z.enum(["heading","notes"]) })).max(5000),
});
export const ItineraryDraftSchema = z.object({
  id: z.string().uuid(), source: text, name: title, review: review.nullable(),
  remainder: z.string().max(400_000).optional(), anchor: title, updated: z.number().int().nonnegative(), version: z.literal(1).default(1),
});
export type ItineraryDraft = z.infer<typeof ItineraryDraftSchema>;
export function readItineraryDraft(raw: string | null) {
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw, scrubPlannerText);
    const saved = ItineraryDraftSchema.safeParse(draft);
    if (saved.success) return saved.data;
    // A changed mapping schema must never strand an earlier source.
    const recover = ItineraryDraftSchema.extend({ source: z.string(), remainder: z.string().optional() }).safeParse({ ...draft, review: null, version: 1 });
    if (recover.success) return recover.data;
  } catch { /* A corrupt draft must not replace the current one. */ }
  return null;
}

export function splitSource(source: string) {
  const parts: string[] = [];
  let current = "";
  for (const line of source.split(/(?<=\n)/)) {
    if (current && (current.length + line.length > IMPORT_LIMIT || current.split("\n").length > 120)) {
      parts.push(current); current = "";
    }
    if (line.length > IMPORT_LIMIT) {
      // Keep a long unbroken line in its original order, with every
      // character available even if a human needs to adjust the boundary.
      let rest = line;
      while (rest.length > IMPORT_LIMIT) {
        const breakAt = rest.lastIndexOf(" ", IMPORT_LIMIT);
        let end = breakAt > IMPORT_LIMIT / 2 ? breakAt + 1 : IMPORT_LIMIT;
        if (rest.charCodeAt(end - 1) >= 0xd800 && rest.charCodeAt(end - 1) <= 0xdbff) end--;
        parts.push(rest.slice(0, end));
        rest = rest.slice(end);
      }
      current = rest;
    } else current += line;
  }
  if (current) parts.push(current);
  return parts;
}
