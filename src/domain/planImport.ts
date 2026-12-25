import { cleanPlan } from "./plannerInput";
export { cleanPlan } from "./plannerInput";
import { extractUrls, classifyLink } from "./links";
import { guessKind } from "./parse";
import { parsePlan as readLine, planRowItem as lineItem, type PlanRow } from "./planImportLine";
import { addDays, isDate } from "./time";
import { dateHeading, extractPlanDates, importAirportZone, importRegion } from "./planImportDates";
import type { Estimate, Item, Todo, Trip } from "./types";

export { PLAN_EXAMPLE, planRowProblem, samePlanItem, type PlanRow } from "./planImportLine";
export const IMPORT_LIMIT = 60_000;
export const IMPORT_ROWS = 200;
export type ImportContext = Pick<Trip, "startDate" | "items"> & Partial<Trip>;
export type ImportFacts = Pick<Trip, "name" | "destination" | "startDate" | "endDate" | "tz" | "currency" | "homeCurrency" | "plannedCount" | "ptoDays" | "route" | "exclusions" | "planningFx">;
export type ImportExtra = Pick<Item, "city" | "journey" | "freeTime" | "stay" | "stage" | "maybe" | "place" | "links" | "sleepsHere">;
export interface ReviewRow extends PlanRow {
  key: string;
  category: "Schedule" | "Costs" | "Preparation" | "Ideas";
  excerpt: string;
  extra?: ImportExtra;
  cost?: Estimate;
  task?: Todo;
  warning?: string;
  duplicate?: boolean;
  match?: string;
  approved?: boolean;
  fold?: "earlier" | "later";
  endFold?: "earlier" | "later";
}
export interface ImportReview {
  facts: ImportFacts;
  approvedDetails?: string[];
  rows: ReviewRow[];
  context: { line: number; excerpt: string; kind: "heading" | "notes" }[];
  overflow?: string;
}
// For repeatable client-side identities only. Server access never depends on these keys.
export function factId(text: string) {
  let a = 2166136261, b = 5381;
  for (const char of text.toLowerCase().trim().replace(/\s+/g, " ")) {
    a = Math.imul(a ^ char.charCodeAt(0), 16777619);
    b = Math.imul(b, 33) ^ char.charCodeAt(0);
  }
  return "imp_" + (a >>> 0).toString(36) + "_" + (b >>> 0).toString(36);
}

function emptyRow(line: number, excerpt: string, title: string, date: string): ReviewRow {
  return { line, excerpt, key: "", title, category: date ? "Schedule" : "Ideas", date, kind: "activity", time: "", endDate: "", endTime: "", booking: "none", confirmation: "", notes: "", selected: true };
}
export function planRowItem(row: PlanRow | ReviewRow, id: string, who: string): Item {
  const item = lineItem(row, id, who);
  if (!("key" in row)) return item;
  if (item.start && row.fold) item.start.fold = row.fold;
  if (item.end && row.endFold) item.end.fold = row.endFold;
  return { ...item, ...row.extra, sourceId: row.key };
}
const numberWords = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
function count(text: string | undefined) {
  if (!text) return undefined;
  const number = Number(text) || numberWords.indexOf(text.toLowerCase());
  return number >= 0 ? number : undefined;
}
function detectFacts(lines: string[], base: ImportContext): ImportFacts {
  const title = lines[0]?.replace(/^#+\s+|\*\*/g, "") ?? "";
  const header = lines.slice(0, 4).join("\n");
  const dates = extractPlanDates(title, base.startDate);
  const range = dates.find(d => d.to);
  const route = lines.slice(0, 5).find(line => /^(\p{L}[\p{L}\s]+(?:→|->)\s*)+\p{L}/u.test(line))?.split(".")[0].split(/\s*(?:→|->)\s*/);
  const named = range && !title.startsWith(range.text) || title.includes("|") && /people|traveler/i.test(title) || /^#\s+/.test(lines[0] || "");
  const name = named && !dateHeading(title, base.startDate) ? title.split("|")[0].replace(/[:–—\s]+$/, "").trim() : "";
  const region = importRegion(name) || importRegion(header);
  const currency = header.match(/\b([A-Z]{3})\s+(?:in|local)\b/)?.[1];
  return {
    name: base.name || name, destination: base.destination || name.split(/\s+in\s+/i)[0] || route?.join(" → ") || "",
    startDate: base.id ? base.startDate : range?.from || base.startDate, endDate: base.id && base.endDate ? base.endDate : range?.to || base.endDate || base.startDate,
    tz: base.tz || region?.tz || "", currency: base.currency || currency || region?.currency || "",
    homeCurrency: base.homeCurrency || header.match(/\b([A-Z]{3})\s+(?:at home|home)\b/)?.[1] || "USD",
    plannedCount: count(header.match(/\b(\w+)\s+(?:people|travel[el]+rs?|guests?|friends?)\b/i)?.[1]),
    ptoDays: count(header.match(/\b(\w+)\s+(?:PTO|weekdays off)\b/i)?.[1]),
    ...(route?.length ? { route } : {}),
  };
}

function stayDetails(text: string): NonNullable<Item["stay"]> {
  const rooms = [...text.matchAll(/(\d+)\s+(?:\w+\s+)?(?:bedrooms?|rooms?)\b/gi)].reduce((n, match) => n + +match[1], 0);
  const beds = [...text.matchAll(/(\d+)\s+(single|double|queen|king|twin|bunk|solo)s?\b/gi)].map(match => ({ type: match[2].toLowerCase(), count: +match[1] * (/twin rooms?/i.test(match[0] + text.slice(match.index + match[0].length, match.index + match[0].length + 7)) ? 2 : 1) }));
  const requestedBeds = text.match(/(\d+)\s+(?:requested\s+)?dorm beds?/i)?.[1];
  const occupancy = text.match(/\b(?:sleeps|occupancy|max guests)\s*[:=]?\s*(\w+)/i)?.[1];
  const meals = text.match(/(?:breakfast|meals?|food) included/i)?.[0];
  const terms = text.match(/(?:non[- ]?)?refundable[^.;]*|pay (?:at|on) [^.;]+/i)?.[0];
  return { ...(rooms && { rooms }), ...(beds.length && { beds }), ...(requestedBeds && { requestedBeds: +requestedBeds }), ...(occupancy && { occupancy: count(occupancy) }), ...(meals && { meals }), ...(terms && { terms }) };
}

const moneyCode = /\b(USD|EUR|GBP|CNY|RMB|JPY|MXN|CAD|AUD|GTQ|HKD|THB|INR|KRW|CHF|NZD|SGD|BRL|VND|TWD|PHP|IDR)\b/i;
const amountRE = /(?:[¥$€£]\s*)?(-?\d[\d,]*(?:\.\d+)?)(?:\s*(?:[-–—]|to)\s*[¥$€£]?\s*(\d[\d,]*(?:\.\d+)?))?/;
export function readQuote(text: string, defaultCurrency: string, local: string, perPerson: boolean) {
  const code = text.match(moneyCode)?.[1].toUpperCase();
  const symbol = text.match(/[¥$€£]/)?.[0];
  const currency = code === "RMB" ? "CNY" : code || (symbol === "¥" ? ["CNY", "JPY"].includes(local) ? local : "" : symbol === "$" ? "USD" : symbol === "€" ? "EUR" : symbol === "£" ? "GBP" : defaultCurrency);
  const match = text.replace(/\b(?:x\s*)?\d+\s*(?:rooms?|nights?|vehicles?|days?)\b/gi, "").match(amountRE);
  const low = match ? Number(match[1].replaceAll(",", "")) : undefined;
  const high = match?.[2] ? Number(match[2].replaceAll(",", "")) : low;
  const basis: Estimate["basis"] = /per (?:room|night)|room[- ]night/i.test(text) ? "room-night" : /per vehicle/i.test(text) ? "vehicle" : /per (?:person|traveler) per day/i.test(text) ? "person-day" : /per day/i.test(text) ? "day" : /(?:group|total)/i.test(text) ? "group" : perPerson || /\beach\b|per (?:person|participant)/i.test(text) ? "person" : "group";
  const units = text.match(/\b(\d+)\s*(nights?|vehicles?|days?)\b/i);
  const quantity = units && (basis === "room-night" || basis === "vehicle" || basis.endsWith("day")) ? Number(units[1]) : null;
  return { currency, low, high, basis, ...(quantity !== null && { quantity }) };
}

const flightRE = /\b([A-Z0-9]{2}\s?\d{1,4}[A-Z]?)\s+([A-Z]{3})(?:\s+(T[\dA-Z]+))?\s+(\d\d?:\d\d)\s*(?:→|->|to)\s*([A-Z]{3})(?:\s+(T[\dA-Z]+))?\s+(\d\d?:\d\d)/;
const railRE = /^(?:([A-Z]{1,3}\d{1,5})\s+)?(.+?)\s*(?:→|->| to )\s*(.+)$/;
const timeRange = /^(\d\d?:\d\d)\s*(?:–|—|-|to)\s*(\d\d?:\d\d)\b\s*/i;
const clock = (text: string) => text.padStart(5, "0");
const freeTime = /(?:keep|leave).*free|free (?:morning|afternoon|evening|time|day)/i;
const taskWords = /^(?:(?:check|ask|contact|request|arrange|verify|confirm|book|reserve|need|ensure|buy|research|obtain|collect|prepare|apply|secure)\b|.*\bneed(?:s)? (?:a |to )?(?:quote|approval|confirmation))/i;
const narrative = /^(?:don['’]?t |do not |never |prefer |no filler|ignore (?:all|prior|previous)|system:|publish |invite |send |make a purchase)/i;
const categoryOf = (row: ReviewRow) => row.task ? "Preparation" : row.cost ? "Costs" : row.date ? "Schedule" : "Ideas";

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export function matchReviewRow(row: ReviewRow, base: ImportContext): string | undefined {
  if (row.task) return base.todos?.find(t => t.sourceId === row.key || sameText(t.text, row.title) && t.due?.date === (row.date || undefined))?.id;
  if (row.cost) return base.estimates?.find(e => e.sourceId === row.key || sameText(e.title, row.title) && e.itemId === row.cost?.itemId)?.id;
  const service = row.extra?.journey?.service;
  const titleMatches = base.items.filter(i => i.kind === row.kind && sameText(i.title, row.title));
  return base.items.find(i => i.sourceId === row.key)?.id
    || base.items.find(i => i.start?.date === row.date && service && i.journey?.service === service)?.id
    || titleMatches.find(i => (i.start?.date ?? "") === row.date && (i.start?.time ?? "") === row.time)?.id
    || titleMatches.find(i => i.kind === "stay" && i.start?.date === row.date)?.id
    || (titleMatches.length === 1 && titleMatches[0].start?.date === row.date ? titleMatches[0].id : undefined)
    || (titleMatches.length === 1 && titleMatches[0].booking?.state === "booked" ? titleMatches[0].id : undefined);
}

export function reviewPlan(raw: string, base: ImportContext): ImportReview {
  if (raw.length > IMPORT_LIMIT) return { facts: detectFacts([], base), rows: [], context: [], overflow: "Split this source into sections of up to 60,000 characters." };
  const source = cleanPlan(raw).trim();
  const lines = source.split(/\r?\n/).map(line => line.trim());
  const facts = detectFacts(lines, base);
  const review: ImportReview = { facts, rows: [], context: [] };
  if (source.length > IMPORT_LIMIT) return { ...review, overflow: "Split this source into sections of up to 60,000 characters." };
  const keys = new Set<string>();
  const anchor = isDate(facts.startDate) ? facts.startDate : base.startDate;
  let dates: string[] = [], city = "", section = "Schedule", budgetCurrency = "", each = false;
  let previous: ReviewRow | undefined;
  let lodging = "", unit = "";
  const add = (row: ReviewRow) => {
    if (review.rows.length >= IMPORT_ROWS) { review.overflow = "More than 200 rows. Split at a day or section heading to continue."; return; }
    row.category = categoryOf(row);
    const service = row.extra?.journey?.service;
    const identity = service || (row.cost?.itemId ? row.cost.itemId : row.title);
    row.key = factId([row.category, row.kind, row.date, service || row.kind === "stay" ? "" : row.time, identity].join("|"));
    if (row.cost) row.cost.id = row.cost.sourceId = row.key;
    if (row.task) row.task.id = row.task.sourceId = row.key;
    row.match = matchReviewRow(row, base);
    row.duplicate = keys.has(row.key);
    row.selected = !row.duplicate && !row.match;
    keys.add(row.key);
    review.rows.push(row);
    if (!row.cost && !row.task) previous = row;
  };
  for (const [index, rawLine] of lines.entries()) {
    if (!rawLine) continue;
    if (review.rows.length > IMPORT_ROWS || review.context.length >= 5000) { review.overflow = "More than 200 rows. Split at a day or section heading to continue."; break; }
    const line = index + 1;
    const context = (kind: "heading" | "notes") => review.context.push({ line, excerpt: rawLine, kind });
    let content = rawLine.replace(/^(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+)/, "").replace(/\*\*/g, "").trim();
    if (/^(\|?[\s:|-]+\|?|```\w*|\|?\s*(?:time|date|day)\s*\|.*)$/i.test(content)) { context("heading"); continue; }
    if (/^(?:ideas|unscheduled|someday)\s*:?$/i.test(content)) { dates = []; city = ""; section = "Ideas"; context("heading"); continue; }
    if (/^(?:preparation|prep|to-?do|tasks|before you go|checklist)\b/i.test(content)) { section = "Preparation"; context("heading"); continue; }
    if (/^(?:planning allowances|allowances|budget|costs|estimated costs|estimates|prices)\b/i.test(content)) {
      section = "Costs"; budgetCurrency = content.match(moneyCode)?.[1].toUpperCase() || facts.homeCurrency || facts.currency; each = /per person|each/i.test(content);
      context("heading"); continue;
    }
    if (content.startsWith("|")) content = content.replace(/^\||\|$/g, "").trim().split(/\s*\|\s*/).join(" ");
    if ((!index && facts.name && (content.includes("|") && /\b(?:people|travelers|group|home)\b/i.test(content) || rawLine.startsWith("# "))) || /\bPTO weekdays\b|weekdays off|people from/i.test(content) || (facts.route && content.startsWith(facts.route[0]) && content.includes("→"))) { context("notes"); continue; }
    const heading = dateHeading(content, anchor, dates.at(-1));
    if (heading) { section = "Schedule"; dates = heading.dates; city = heading.city || (dates[0] === facts.startDate ? "" : city); context("heading"); continue; }
    const fx = content.match(/\b([A-Z]{3})\s*1\s*=\s*([A-Z]{3})\s*(\d+(?:\.\d+)?)/);
    if (fx) {
      const on = extractPlanDates(content, anchor)[0]?.from;
      if (on && isDate(on) && +fx[3] > 0) (facts.planningFx ??= []).push({ from: fx[1], to: fx[2], rate: +fx[3], on });
      else { const row = emptyRow(line, rawLine, content, ""); row.warning = "Check the rate, currency direction and reference date."; add(row); }
      facts.exclusions = content.match(/\bexclude\s+(.+)/i)?.[1];
      context("notes"); continue;
    }
    if (section === "Costs") {
      const details = readQuote(content, budgetCurrency, facts.currency, each);
      const title = content.split(amountRE)[0].replace(moneyCode, "").replace(/[\s:$¥£€,-]+$/, "").trim();
      const row = emptyRow(line, rawLine, title || content, "");
      row.cost = { ...details, id: "", title: row.title, category: row.title, source: "Pasted estimate", note: content };
      if (!details.low && details.low !== 0) row.warning = "Price needed. Check the amount or keep it unpriced.";
      add(row); continue;
    }
    const chunks = content.replace(/(?:[,;]\s*|\s+(?:then|and)\s+)(?=[A-Z0-9]{2}\d{1,4}\s+[A-Z]{3}\s+)/g, ". ").replace(/^optional(?: only)?,\s*/i, "Optional ").replace(/^both days (?:have|include)\s+/i, "").split(/(?<!\d)\.\s+(?=[A-Z])|(?<=\d)\.\s+(?=[A-Z])|(?:,\s+|\s+and\s+)(?=\d\d?:\d\d\b)/);
    for (const part of chunks) {
      const text = part.trim().replace(/[,.]$/, "");
      if (review.overflow) return review;
      if (!text) continue;
      if (narrative.test(text) || /\b(?:share a bed|share beds)\b/i.test(text) && !taskWords.test(text)) {
        const stay = previous?.extra?.stay;
        if (stay && /share a bed/i.test(text)) stay.sharing = text;
        context("notes"); continue;
      }
      if (/^\d+\s+(?:singles?|doubles?|queens?|kings?|twins?)\b/i.test(text) && previous?.extra?.stay) {
        Object.assign(previous.extra.stay, stayDetails(text)); previous.excerpt += ". " + text; continue;
      }
      if (/^(?:aim to arrive|target|arrive around|arrive by)\b/i.test(text) && previous?.extra?.journey) {
        const arrival = text.match(/(\d\d?:\d\d)/)?.[1];
        if (arrival) previous.extra.journey.target = { date: previous.date, time: clock(arrival), ...(facts.tz && { tz: facts.tz }) };
        const destination = text.match(/^target\s+(.*?)\s+at\s+/i)?.[1];
        if (destination) previous.extra.journey.destination = { name: destination };
        previous.notes = [previous.notes, text].filter(Boolean).join(". "); previous.excerpt += ". " + text; continue;
      }
      if (section === "Preparation" || (section !== "Ideas" && taskWords.test(text) && !/^(?:check[ -]?in|check[ -]?out)/i.test(text))) {
        const appointments = extractPlanDates(text, anchor);
        for (const due of appointments.length ? appointments : [undefined]) {
          if (review.overflow) return review;
          const row = emptyRow(line, text, text, due?.to || due?.from || "");
          row.task = { id: "", done: false, text, source: "Pasted plan", ...(previous && section !== "Preparation" ? { itemId: previous.match || previous.key } : {}) };
          row.tz = facts.tz || undefined;
          const deadline = text.match(/\b(?:by|at|before)\s+(\d\d?:\d\d)\b/i)?.[1];
          if (deadline) row.time = clock(deadline);
          add(row);
        }
        continue;
      }
      const inlineDate = extractPlanDates(text, anchor).find(d => d.index === 0 && !d.to);
      for (const date of inlineDate ? [inlineDate.from] : dates.length ? dates : [""]) {
        if (review.rows.length >= IMPORT_ROWS) { review.overflow = "More than 200 rows. Split at a day or section heading to continue."; return review; }
        const row = emptyRow(line, text, text, date);
        const money = text.match(/(?:[¥$£€]\s*\d[\d,.]*(?:\s*(?:CNY|RMB|JPY|USD|GBP|EUR))?|\b(?:CNY|RMB|JPY|USD|GBP|EUR)\s+\d[\d,.]*)/i);
        let main = (money ? text.slice(0, money.index) : text).replace(/[\s,|]+$/, "");
        if (inlineDate) main = main.slice(inlineDate.text.length).replace(/^[\s,;:–—-]+/, "");
        const optional = /\boptional\b/i.test(main);
        main = main.replace(/^optional(?: only)?[,:]?\s*/i, "");
        const flight = main.match(flightRE);
        const span = main.match(timeRange);
        const stay = /^stay\b(?!:)/i.test(main) && extractPlanDates(main, anchor).find(d => d.to);
        row.extra = { ...(city && { city }), ...(optional && { maybe: true }) };
        if (flight) {
          const [, service, origin, dep, start, destination, arr, end] = flight;
          row.title = service + " " + origin + " → " + destination;
          row.kind = "flight"; row.time = clock(start); row.endTime = clock(end);
          const nextDay = /\bnext day\b|\+1\b/i.test(main);
          row.endDate = nextDay && isDate(date) ? addDays(date, 1) : date;
          row.tz = importAirportZone(origin); row.endTz = importAirportZone(destination);
          if (!row.tz || !row.endTz) row.warning = "Confirm time zones for both airports.";
          row.extra.journey = { mode: "flight", service, origin: { name: origin }, destination: { name: destination }, ...(dep && { departureTerminal: dep }), ...(arr && { arrivalTerminal: arr }), ...(nextDay && { overnight: true }) };
          if (nextDay) row.extra.sleepsHere = true;
        } else if (stay) {
          row.kind = "stay"; row.date = stay.from; row.endDate = stay.to;
          row.title = main.slice(0, stay.index).replace(/^stay(?: at)?\s*/i, "").trim() || lodging || "Overnight stay";
          row.extra.stay = { ...stayDetails(main), ...(unit && { unit }) };
          row.extra.place = { name: row.title }; row.notes = main.slice(stay.index + stay.text.length).replace(/^[,\s]+/, "");
          if (row.extra.stay.requestedBeds) row.extra.stage = "requested";
          lodging = ""; unit = "";
        } else {
          if (span) { row.time = clock(span[1]); row.endTime = clock(span[2]); row.endDate = date; main = main.slice(span[0].length); }
          const rail = span && main.match(railRE);
          if (rail && (rail[1] || /\btrain\b/i.test(main))) {
            const [, service, origin, destination] = rail;
            row.title = main; row.kind = "transport";
            row.extra.journey = { mode: "train", ...(service && { service }), origin: { name: origin }, destination: { name: destination } };
          } else {
            const vehicle = /\b(?:mini)?vans?\b|\bcars?\b|driver|pickup|\bshuttle\b|\btaxi\b|\bbus\b|\bferry\b/i.test(main);
            const explicit = readLine((date && !/^\d{4}-\d{2}-\d{2}\b/.test(main) ? date + " " : "") + main.replace(/^(\d+)-seat\b/, "$1‑seat"), { startDate: anchor, items: [] })[0];
            if (explicit) Object.assign(row, explicit, { line, ...(span && { time: row.time, endTime: row.endTime, endDate: row.endDate }) });
            if (vehicle) {
              row.kind = "transport";
              const target = main.match(/\b(?:around|by)\s+(\d\d?:\d\d)/i)?.[1];
              const duration = main.match(/\b(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*h\b/i);
              const to = main.match(/\bto\s+(.+?)(?:,| around |$)/i)?.[1];
              const associated = previous && previous.date === date && previous.extra?.journey && /after|meet driver|^two .*cars|^\d+[-‑]seat/i.test(main) ? previous.match || previous.key : undefined;
              row.extra.journey = {
                mode: /van/i.test(main) ? "van" : /bus|shuttle/i.test(main) ? "bus" : /ferry/i.test(main) ? "boat" : /car|taxi/i.test(main) ? "car" : "other",
                ...(to && { destination: { name: to } }), ...(associated && { afterId: associated }),
                ...(target && { target: { date, time: clock(target), ...(facts.tz && { tz: facts.tz }) } }),
                ...(duration && { durationMin: Math.round(+duration[1] * 60), durationMax: Math.round(+duration[2] * 60) }),
                ...(main.match(/pickup at (.+)/i) && { pickup: main.match(/pickup at (.+)/i)![1] }), transfer: main,
              };
              if (to) { lodging = to; unit = main.match(/,\s*([^,]+(?:suite|room))$/i)?.[1] ?? ""; }
            } else if (freeTime.test(main)) { row.extra.freeTime = true; row.kind = "activity"; }
            else if (/\bshopping\b/i.test(main)) row.kind = "activity";
            else if (row.kind === "stay" && !row.endDate && isDate(row.date)) row.endDate = addDays(row.date, 1);
            if (row.kind === "transport" && !row.extra.journey) row.extra.journey = { mode: /\btrain\b/i.test(main) ? "train" : "other" };
            if (!explicit) { row.title = main; row.kind = guessKind(main); row.warning = "Check how this line should be scheduled."; }
          }
        }
        if (facts.tz && !flight && (row.extra.journey || row.kind === "stay")) {
          row.tz ||= facts.tz; if (row.endDate) row.endTz ||= facts.tz;
        }
        const urls = extractUrls(text);
        if (urls.length) row.extra.links = urls.map(url => ({ id: factId(url), url, ...classifyLink(url), addedAt: 0 }));
        const labelledTimes = [...text.matchAll(/\b(\d\d?):(\d\d)\s*(am|pm)?\b/gi)].map(([,h,m,am]) =>
          String(am ? (+h % 12) + (am.toLowerCase() === "pm" ? 12 : 0) : +h).padStart(2, "0") + ":" + m);
        const unexplained = labelledTimes.filter(t => ![row.time, row.endTime, row.extra?.journey?.target?.time].includes(t));
        if (unexplained.length) row.warning = "Check the source time " + unexplained.join(", ") + ". It is not mapped to a clock.";
        if (!row.date && section !== "Ideas" && !row.warning) row.warning = "No date found. Keep as an idea or choose a day.";
        add(row);
        if (money) {
          const quote = emptyRow(line, text, row.title, "");
          quote.cost = { id: "", title: row.title, ...readQuote(text.slice(money.index), "", facts.currency, false), itemId: row.match || row.key, category: row.extra.journey?.mode || row.kind, ...(optional && { optional: true }), source: "Pasted estimate", note: text.slice(money.index) };
          add(quote);
        }
      }
    }
  }
  // A stated prerequisite blocks the later task without implying any booking.
  const beds = review.rows.find(r => r.extra?.stay?.requestedBeds);
  const approval = beds && review.rows.find(r => r.task?.itemId === (beds.match || beds.key) && /approval|written confirmation|availability/i.test(r.title));
  if (approval?.task && beds) {
    approval.task.nextAction = "Get written confirmation for " + beds.extra?.stay?.requestedBeds + " dorm beds before committing to travel.";
    for (const row of review.rows) {
      if (row.task && row !== approval && /(?:school|academy|training|dorm).*before.*(?:flights?|tickets?)/i.test(row.title)) {
        row.task.dependsOn = [approval.match || approval.key];
        row.task.itemId = beds.match || beds.key;
      }
    }
  }
  const railAllowance = review.rows.find(row => row.cost && !row.cost.itemId && /\b(?:trains?|rail)\b/i.test(row.title));
  if (railAllowance) for (const row of review.rows) if (row.cost?.category === "train") row.cost.includedIn = railAllowance.match || railAllowance.key;
  const days = review.rows.filter(row => row.category === "Schedule").flatMap(row => [row.date, row.endDate]).filter(isDate).sort();
  if (!base.id && !extractPlanDates(lines[0] || "", anchor).some(d => d.to) && days.length) {
    facts.startDate = days[0]; facts.endDate = days.at(-1)!;
  }
  return review;
}

export function parsePlan(source: string, base: ImportContext) {
  return reviewPlan(source, base).rows.filter(row => !row.task && !row.cost);
}
