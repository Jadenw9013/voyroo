import { expect, it } from "vitest";
import { calendarFile } from "./calendar";
import type { Trip } from "./types";

const sample: Trip = {
  id: "route", name: "A weekend away", schema: 2, people: [], todos: [], startDate: "2028-04-28", endDate: "2028-05-01", tz: "Asia/Tokyo", destination: "Airport", currency: "USD",
  items: [{
    id: "return", kind: "flight", title: "Flight, east; testing\nATTENDEE:ignored",
    start: { date: "2028-04-29", time: "19:45", tz: "Asia/Tokyo" }, end: { date: "2028-04-29", time: "11:30", tz: "America/Los_Angeles" },
    journey: { mode: "flight", origin: { name: "南口".repeat(25) }, destination: { name: "Harbor" }, bundleId: "private_ticket" },
    notes: "PRIVATE_NOTES", booking: { state: "booked", confirmation: "PRIVATE_CODE" },
  }, { id: "walk", kind: "activity", title: "Walk", start: { date: "2028-04-30" } },
  { id: "option", kind: "activity", maybe: true, title: "OPTIONAL_PLAN", start: { date: "2028-04-30" } }],
};

it("writes one event across the date line, neutralizes injected fields and folds UTF-8 safely", () => {
  const calendar = calendarFile(sample, 0);
  for (const line of calendar.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  const unfolded = calendar.replaceAll("\r\n ", "");
  expect(unfolded).toContain("DTSTART:20280429T104500Z\r\nDTEND:20280429T183000Z");
  expect(unfolded).toContain("DTSTART;VALUE=DATE:20280430\r\nDTEND;VALUE=DATE:20280501");
  expect(unfolded).toContain("LOCATION:" + "南口".repeat(25));
  expect(unfolded).not.toMatch(/PRIVATE_CODE|private_ticket|PRIVATE_NOTES|OPTIONAL_PLAN|\r\nATTENDEE:/);
  expect(unfolded.match(/BEGIN:VEVENT/g)).toHaveLength(2);
});
