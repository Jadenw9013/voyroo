import { expect, it } from "vitest";
import { seedTrip } from "@/server/seed";
import { prepareChange } from "./change";
import { TripSchema } from "./schema";

const trip = seedTrip();
const meta = { author: "Sam" };
const state = { trip, version: 1 };
const line = { id: "suite", currency: "USD", title: "Suite", basis: "group", low: 500, high: 600 };
it("round trips old v2 snapshots and queued edits with new facts and undo", () => {
  const updated = prepareChange(state, [
    { op: "trip.update", set: { plannedCount: 4, ptoDays: 2, route: ["Lisbon"] } },
    { op: "estimate.add", estimate: line },
    { op: "estimate.update", id: "suite", set: { high: 620 } },
    { op: "todo.add", todo: { id: "beds", text: "Check beds", done: false, due: { date: "2029-08-01", time: "08:00", tz: "Europe/Lisbon" } } },
    { op: "item.add", item: { id: "leg", title: "Coach", kind: "transport", journey: { mode: "bus", origin: { name: "Port" } } } },
  ], meta);
  expect(updated.ok).toBe(true);
  if (!updated.ok) return;
  expect(TripSchema.parse(updated.trip).estimates?.[0].high).toBe(620);
  const undo = prepareChange({ trip: updated.trip, version: 2 }, updated.entry.inverse, meta);
  expect(undo.ok && undo.trip).toEqual(trip);
});
it("rejects inverted ranges and circular dependencies atomically", () => {
  expect(prepareChange(state, [{ op: "estimate.add", estimate: { ...line, high: 4 } }], meta).ok).toBe(false);
  expect(prepareChange(state, ["alpha", "beta"].map((id, n) => ({ op: "todo.add", todo: { id, text: id, done: false, dependsOn: [n ? "alpha" : "beta"] } })), meta).ok).toBe(false);
});

it("rehearses a compatible rollback after new data exists", () => {
  const result = prepareChange(state, [{op: "estimate.add", estimate: line}, {op:"trip.update", set:{plannedCount:5}}], meta);
  if (!result.ok) throw new Error("Setup failed");
  const restored = {version: 2, trip: TripSchema.parse(JSON.parse(JSON.stringify(result.trip)))};
  const stopped = { ...meta, planningWrites: false };
  expect(prepareChange(restored, [{op:"estimate.remove",id:line.id}], stopped).ok).toBe(false);
  const queued = prepareChange(restored, [{op:"todo.add", todo:{id:"queued",text:"Print train ticket",done:false}}], stopped);
  expect(queued.ok && queued.trip.estimates).toEqual([line]);
  expect(queued.ok && queued.trip.plannedCount).toBe(5);
});
