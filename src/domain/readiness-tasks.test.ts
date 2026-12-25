import { describe, expect, it } from "vitest";
import { seedTrip } from "@/server/seed";
import { nextTask, taskStatus } from "./readiness";
import type { Todo, Trip } from "./types";

const now = Date.parse("2029-07-08T19:00:00Z");
const confirm: Todo = { id: "hold", text: "Get written confirmation", done: false, itemId: "lodge" };
const book: Todo = { id: "ticket", text: "Buy tickets", done: false, dependsOn: ["hold"] };
const other: Todo = { id: "visa", text: "Check dates", done: false, due: { date: "2029-07-08", tz: "Asia/Tokyo" } };
const trip: Trip = { ...seedTrip(), todos: [other, book, confirm], items: [{ id: "lodge", title: "Forest lodge", kind: "stay" }] };

describe("travel readiness", () => {
  it("surfaces the prerequisite before its blocked purchase, and never marks it booked", () => {
    expect(nextTask(trip, now)?.id).toBe(confirm.id);
    expect(taskStatus(book, trip, now).section).toBe("blocked");
    expect(taskStatus(other, trip, now).section).toBe("overdue");
    const approved = { ...trip, todos: [{ ...confirm, done: true }, book] };
    expect(taskStatus(book, approved, now).section).toBe("open");
    expect(approved.items[0].booking).toBeUndefined();
  });
  it("keeps a broken link visible until explicitly removed or restored", () => {
    expect(taskStatus(confirm, { ...trip, items: [] }, now).section).toBe("blocked");
    expect(taskStatus(book, { ...trip, todos: [book] }, now).section).toBe("blocked");
    expect(taskStatus(confirm, trip, now).section).toBe("open");
  });
  it("uses each local deadline and treats dates without times as due through that day", () => {
    const due = { date: "2029-07-08", tz: "America/Los_Angeles" };
    expect(taskStatus({ ...other, due }, trip, now).section).toBe("soon");
    expect(taskStatus({ ...other, due: { ...due, time: "10:00" } }, trip, now).section).toBe("overdue");
    expect(taskStatus({ ...other, due: { ...due, date: "2029-09-01" } }, trip, now).section).toBe("open");
  });
});
