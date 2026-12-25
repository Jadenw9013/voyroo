import { stripCards } from "./change";

export function cleanPlan(text: string) {
  return stripCards(text)
    .replace(/\b(passport(?:\s+(?:number|no\.?))?|passcode|password|api[_ -]?key|access[_ -]?token)\s*(?:[:=#]\s*|\s+(?=[A-Z]*\d))[\w./+-]{3,}/gi, "$1 [removed]")
    .replace(/\b(?:bearer\s+|sk-|AIza)[a-z0-9_.-]{16,}/gi, "[credential removed]");
}

export const looksLikeItinerary = (source: string) => source.length > 6000 ||
  source.includes("\n") && /(?:day\s+\d+|[0-2]?\d:\d\d|^\|.+\||\d{4}-\d\d-\d\d|\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\w*,? (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))/im.test(source);

/** Scrub each literal before JSON adds escapes. Matching a serialized blob
 * misses sensitive values immediately after a newline (the preceding “n”
 * is a word character), and can accidentally redact structural content. */
export const scrubPlannerText = (_key: string, value: unknown) => typeof value === "string" ? cleanPlan(value) : value;
export const cleanPlannerJSON = (value: unknown) => JSON.stringify(value, scrubPlannerText);
