import { describe, expect, it } from "vitest";
import { sampleJourney } from "./planImport.fixture";
import { parsePlan } from "./planImport";

describe("acceptance paste", () => {
  it("recognizes repeated dates, the table and independent flight legs without a model", () => {
    const rows = parsePlan(sampleJourney, { startDate: "2027-04-10", items: [] });
    expect(new Set(rows.map(r => r.date).filter(Boolean)).size).toBe(9);
    expect(rows.filter(r => r.kind === "flight")).toHaveLength(4);
    expect(rows.filter(r => /training|practice/i.test(r.title))).toHaveLength(8);
    expect(rows.find(r => r.title.includes("杉园"))).toMatchObject({ date: "2027-04-12", time: "09:00" });
  });
});

import { cleanPlan, readQuote, reviewPlan } from "./planImport";
import { splitSource, readItineraryDraft } from "./planImportDraft";
import { detailDiff, ReviewedPlanSchema, importOps, mergeRows, overlapWarnings, reviewedValues, rowDiff, rowProblem, splitRow } from "./planImportReview";
import { reviewedTrip, type PlannerDraft } from "./planner";
import { plannerRecovery } from "./plannerRecovery";
import { focusedMove } from "./plannerMove";
import { prepareChange } from "./change";
import { daysBetween, instantOf } from "./time";
import { budget } from "./budget";
import { nextTask } from "./readiness";

const base = { startDate: "2027-01-01", items: [] };
const read = (source = sampleJourney) => reviewPlan(source, base);
const saved = () => reviewedTrip(ReviewedPlanSchema.parse(reviewedValues(read())), { id: "spring", name: "Ana", homeTz: "America/Los_Angeles" });

describe("source reconciliation and reviewed intake", () => {
  it("retains every meaningful source line through the reviewed trip boundary", () => {
    const review = read();
    expect(review.overflow).toBeUndefined();
    const lines = new Set([...review.rows, ...review.context].map(r => r.line));
    expect(sampleJourney.split("\n").flatMap((text,i) => text.trim() && !lines.has(i+1) ? [i+1] : [])).toEqual([]);
    expect(review.rows.map(r => rowProblem(r, review.facts)).filter(Boolean)).toEqual([]);
    const trip = saved();
    expect(trip).toMatchObject({ people: ["Ana"], plannedCount: 7, ptoDays: 5, startDate: "2027-04-10", endDate: "2027-04-18" });
    expect(trip.items.every(i => !i.booking)).toBe(true);
    expect(trip.items.filter(i => i.kind === "flight").map(i => (instantOf(i.end,trip.tz)! - instantOf(i.start,trip.tz)!)/60000)).toEqual([810,185,220,710]);
    expect(trip.items.filter(i => i.kind === "stay").map(i => daysBetween(i.start!.date,i.end!.date))).toEqual([2,3,2]);
    expect(trip.items.find(i => i.stay?.unit)?.stay?.beds?.reduce((n,b) => n + b.count,0)).toBe(6);
    expect(trip.items.find(i => i.stay?.requestedBeds)).toMatchObject({ stage:"requested", stay: { meals:"meals included", requestedBeds:7 } });
    expect(trip.items.filter(i => i.journey?.mode === "train")).toHaveLength(2);
    expect(trip.items.find(i => /Meet driver after/.test(i.title))).toMatchObject({ start:{date:"2027-04-13"}, journey: { durationMin: 120, durationMax:150, target: { time:"17:40" } } });
    expect(trip.items.find(i => /Meet driver after/.test(i.title))?.start?.time).toBeUndefined();
    expect(trip.items.find(i => i.start?.time === "03:15")?.journey?.target?.time).toBe("04:15");
    expect(trip.items.filter(i => i.freeTime)).toHaveLength(2);
    expect(trip.todos.filter(t => /rail release/.test(t.text)).map(t => t.due?.date)).toEqual(["2027-04-01","2027-04-02"]);
    expect(nextTask(trip, Date.parse("2027-01-01"))?.nextAction).toContain("dorm beds");
    expect(trip.estimates?.filter(e => e.includedIn).map(e => e.low)).toEqual([480,310]);
    expect(budget(trip)).toHaveLength(1);
    expect(budget(trip,7,{ [trip.estimates!.find(e => e.optional)!.id]:3 })[0].optionalLow).toBe(33000);
    expect(trip.planningFx).toEqual([{from:"USD",to:"CNY",rate:6.9,on:"2027-01-05"}]);
    expect(trip.exclusions).toContain("bag fees");
  });

  it("finds two missing training days plus neglected pickup, prices and stops in a valid lean reply", () => {
    const trip = saved();
    const draft: PlannerDraft = {
      name: trip.name, destination: trip.destination, startDate: trip.startDate, endDate: trip.endDate,
      tz: trip.tz, currency: "CNY", homeCurrency: "USD", travelerName: null, people: [], notes: "",
      items: trip.items.filter(i => !/training|practice|pickup/i.test(i.title)).map(i => ({ title:i.title, kind:i.kind, start:i.start || null, end:i.end || null, placeName:null, notes:"" })),
    };
    const result = plannerRecovery([{ role:"user", content: sampleJourney }],draft);
    expect(result?.dates).toEqual(["2027-04-14","2027-04-15"]);
    expect(result?.messageText).toContain("two training dates");
    expect(result?.count).toBeGreaterThan(10);
    expect(plannerRecovery([{ role:"user", content: "A quick weekend in Berlin" }],draft)).toBeUndefined();
    expect(saved().items.filter(i => i.start?.time === "03:15")).toHaveLength(1);
  });

  it("protects the full source at size boundaries and can resume a draft after its editable schema evolves", () => {
    const source = "Day 1\n" + Array.from({length:100}, (_,i) => "09:00 Museum " + i + " | notes: " + "z".repeat(310)).join("\n");
    const review = read(source);
    expect(review.rows).toHaveLength(100);
    expect(review.rows[99].notes.length).toBe(310);
    const oversized = source + "\n" + source;
    expect(read(oversized).overflow).toContain("60,000");
    expect(splitSource(oversized).join("")).toBe(oversized);
    const draft = { id:crypto.randomUUID(),anchor:base.startDate,updated:1, name:"Ana",source,review };
    expect(readItineraryDraft(JSON.stringify(draft))?.review?.rows).toHaveLength(100);
    expect(readItineraryDraft(JSON.stringify({...draft, review:{legacy:true}}))).toMatchObject({source,review:null});
    expect(cleanPlan("passport: X1234567\npassword=letmein 4111 1111 1111 1111")).not.toMatch(/X1234567|letmein|4111/);
  });

  it("retains separate sessions and supports correction, splits, merges, conflicts, malformed prices and unavailable exchange rates", () => {
    const review = read("# Kyoto, Japan\nDay 1\n08:00 Garden and Shrine\n08:00 Breakfast\nDay 2\n08:00 Garden and Shrine\nCosts in JPY\nLunch ¥600.50\nTicket 55–44 EUR");
    expect(review.facts.currency).toBe("JPY");
    expect(review.rows[0].key).not.toBe(review.rows[2].key);
    expect(overlapWarnings(review.rows, review.facts.tz).size).toBe(2);
    expect(splitRow(review.rows,0)[1].title).toBe("Shrine");
    expect(mergeRows(review.rows,0)[1].selected).toBe(false);
    expect(review.rows.filter(r => rowProblem(r,review.facts))).toHaveLength(2);
    expect(readQuote("¥880 CNY each", "USD", "JPY", true).currency).toBe("CNY");
    expect(readQuote("¥880 JPY", "USD", "CNY", true).currency).toBe("JPY");
    expect(readQuote("¥880", "USD", "EUR", true).currency).toBe("");
    expect(review.facts.planningFx).toBeUndefined();
    const other = read("# Kyoto, Japan\nMonday\n09:15 Walk 清水寺 https://example.com/hike\nTuesday\n10:00 Garden");
    expect(other.rows).toHaveLength(2);
    expect(other.rows[0].extra?.links?.[0].url).toBe("https://example.com/hike");
    expect(other.rows.every(r => !r.cost && r.kind !== "flight")).toBe(true);
  });

  it("matches reorders and reports a changed checkout, service endpoint, zone and price without adding copies", () => {
    const trip = saved();
    expect(importOps(reviewPlan(sampleJourney,trip), trip, "Ana")).toEqual([]);
    const edited = sampleJourney.replace("Apr 11–13", "Apr 11–14").replace("G888 Chongqing North", "G888 Alternate station").replace("Flights 1100–1500","Flights 1200–1700");
    const review = reviewPlan(edited,trip);
    const diff = review.rows.filter(r => rowDiff(r,trip).length);
    expect(diff.some(r => r.kind === "stay")).toBe(true);
    expect(diff.some(r => r.extra?.journey?.mode === "train")).toBe(true);
    expect(diff.some(r => r.cost?.high === 1700)).toBe(true);
    expect(review.rows.some(r => r.selected)).toBe(false);
    const flight = review.rows.find(r => r.kind === "flight")!;
    flight.endTz = "Asia/Tokyo";
    expect(rowDiff(flight,trip).join(" ")).toContain("Asia/Tokyo");
    trip.items.find(i=>i.id === flight.match)!.booking = {state:"booked",confirmation:"DO-NOT-CHANGE"};
    flight.selected = true;
    expect(() => importOps(review,trip,"Ana")).toThrow(/reservation/);
    flight.approved = true;
    const ops = importOps(review,trip,"Ana");
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({op:"item.update",id:flight.match,set:{end:{tz:"Asia/Tokyo"}}});
  });

  it("applies atomically and undoes the smallest requested change while preserving other edits", () => {
    const trip = saved();
    const move = focusedMove("Move just the shoot an hour earlier",trip)!;
    const result = prepareChange({trip,version:1},[move.op],{author:"Ana"});
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.trip.items.find(i=>i.maybe)).toMatchObject({start:{time:"14:15"},end:{time:"18:15"}});
    expect(result.trip.estimates).toEqual(trip.estimates);
    const undo = prepareChange({trip:{...result.trip,notes:"Concurrent note"},version:3},result.entry.inverse,{author:"Ana",confirmed:true});
    expect(undo.ok && undo.trip.items).toEqual(trip.items);
    expect(undo.ok && undo.trip.notes).toBe("Concurrent note");
  });
});

it("requires separate approval before updating a saved trip’s shared assumptions", () => {
  const trip = saved();
  const review = reviewPlan("# Spring | 8 people\nFour weekdays off\nDay 1\n09:40 Gallery", trip);
  expect(review.facts).toMatchObject({ plannedCount: 8, ptoDays: 4 });
  expect(importOps(review, trip, "Ana").map(op => op.op)).toEqual(["item.add"]);
  const planned = detailDiff(review, trip).find(d => d.key === "plannedCount")!;
  expect(planned).toMatchObject({ before:"7", after:"8", selected:false });
  review.approvedDetails = [planned.token];
  expect(importOps(review, trip, "Ana")[0]).toEqual({ op:"trip.update", set:{ plannedCount:8 } });
  expect(importOps(review, { ...trip, plannedCount:9 }, "Ana").map(op => op.op)).toEqual(["item.add"]);
  const unrelated = {from:"EUR", to:"USD", rate:1.2, on:"2029-05-01"};
  trip.planningFx?.push(unrelated);
  review.facts.planningFx = [{from:"CNY", to:"USD", rate:0.14, on:"2029-05-01"}];
  review.approvedDetails = [detailDiff(review,trip).find(d => d.key === "planningFx")!.token];
  const recovered = readItineraryDraft(JSON.stringify({ id:crypto.randomUUID(),anchor:base.startDate,updated:1, name:"Ana",source:"reviewed text",review }))!;
  expect(importOps(recovered.review!,trip,"Ana")[0]).toEqual({ op:"trip.update", set:{ planningFx:[...review.facts.planningFx, unrelated] } });
});
