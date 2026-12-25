import { describe, expect, it } from "vitest";
import { calendarDay, costs, dayRows, initialDay, missing, nights, nowNext, phase, travelWindow } from "./derive";
import { coordsFromMapsUrl, groundLine, stopsFor } from "./geo";
import { connections, dayCity, elapsedMinutes, scheduleWarnings } from "./journey";
import { driverText } from "./essentials";
import { dayLegs } from "./travel";
import { offlineBookings } from "./offlineBookings";
import { guessKind, parseExpense, parseLine } from "./parse";
import { instantOf } from "./time";
import type { Item, Trip } from "./types";

const west = "America/Los_Angeles";
const east = "Asia/Shanghai";
const coast = "Asia/Hong_Kong";
const startDate = "2027-04-17";
const endDate = "2027-04-25";
const outbound: Item = {
  id: "out", title: "Morning flight", kind: "flight",
  start: { date: startDate, time: "10:45", tz: west },
  end: { date: "2027-04-18", time: "15:15", tz: east },
  journey: { mode: "flight", service: "ZX101", origin: { name: "West" }, destination: { name: "East" } },
};
const back: Item = {
  id: "back", title: "Return flight", kind: "flight",
  start: { date: endDate, time: "12:40", tz: coast },
  end: { date: endDate, time: "09:30", tz: west },
  journey: { mode: "flight", service: "ZX104", origin: { name: "Coast" }, destination: { name: "West" } },
};
const trip: Trip = {
  id: "sample", name: "Island tour", destination: "Islands", schema: 2, startDate, endDate, tz: east, currency: "USD", people: [], todos: [],
  items: [back, outbound],
};
const context = { trip, nowMs: Date.parse("2027-04-17T00:00:00Z"), me: "Jo" };

describe("quick entry", () => {
  it.each(["00:00", "03:30", "05:30", "06:30", "09:10"])("uses the explicitly padded hour %s", (time) => {
    expect(parseLine(time + " pickup", context)).toMatchObject({ type: "item", draft: { start: { time }, guessedTime: false } });
  });
  it.each(["03:30 PM", "3:30 pm", "15:30"])("respects %s", (time) => {
    expect(parseLine(time + " pickup", context)).toMatchObject({ type: "item", draft: { start: { time: "15:30" }, guessedTime: false } });
  });
  it("recognizes both ends of a padded range and an overnight range", () => {
    expect(parseLine("05:20–06:15 practice", context)).toMatchObject({ draft: { start: { time: "05:20" }, end: { time: "06:15" } } });
    expect(parseLine("23:30–00:20 transfer", context)).toMatchObject({ draft: { end: { date: "2027-04-18", time: "00:20" } } });
  });
  it.each(["¥411 CNY", "¥411 RMB", "CNY ¥411", "411 cny", "RMB 411"])("uses the explicit code in %s", (amount) => {
    expect(parseExpense("I paid " + amount + " for rail", context)).toMatchObject({ currency: "CNY", amount: 411, title: "Rail" });
  });
  it("respects yen, trip context and unresolved currency", () => {
    const yuan = { ...context, trip: { ...trip, currency: "CNY" } };
    expect(parseExpense("I paid ¥412 JPY", yuan)).toMatchObject({ currency: "JPY" });
    expect(parseExpense("I paid ¥412", yuan)).toMatchObject({ currency: "CNY" });
    expect(parseExpense("I paid ¥412", context)).toMatchObject({ ambiguousYen: true });
  });
  it.each([
    ["G482 South to Central", "transport"], ["van to Sun Hotel", "transport"], ["Minivans to station", "transport"],
    ["Tidepool Homestay", "stay"], ["Trading Street Market for shopping", "activity"], ["Market lunch", "food"],
  ])("classifies %s", (text, kind) => expect(guessKind(text)).toBe(kind));
});

describe("local endpoints", () => {
  it("shows travel-day places in route order when there is no city heading", () => {
    expect(dayCity(trip, startDate)).toBe("West");
    expect(dayCity(trip, endDate)).toBe("Coast → West");
    expect(dayCity({ ...trip, items: [{ ...back, city: "Port" }] }, endDate)).toBe("Port");
    expect(dayCity({ ...trip, items: [{ ...back, maybe: true }] }, endDate)).toBe("");
  });
  it("takes an explicit map pin but never treats the center of a map as a station", () => {
    const url = "https://www.google.com/maps/place/Station/@32.5,89.5,15z";
    expect(coordsFromMapsUrl(url, true)).toBeNull();
    expect(coordsFromMapsUrl(url + "/data=!3d32.1!4d89.2", true)).toEqual({ lat: 32.1, lng: 89.2 });
  });
  it("prefers the actual booking when another leg still carries a quote", () => {
    const quoted = { ...outbound, journey: { ...outbound.journey!, bundleId: "joint" }, booking: { state: "todo" as const, price: { amount: 150, currency: "EUR" } } };
    const booked = { ...back, journey: { ...back.journey!, bundleId: "joint" }, booking: { state: "booked" as const, price: { amount: 125, currency: "EUR" } } };
    expect(costs({ ...trip, items: [quoted, booked] })).toEqual([{ currency: "EUR", booked: 125, toBook: 0 }]);
  });
  it("keeps the flight active until the actual landing, with two rows for the same day", () => {
    const now = Date.parse("2027-04-25T09:10:00-07:00");
    expect(phase(trip, now)).toBe("during");
    expect(calendarDay(trip, now, travelWindow(trip))).toBe(endDate);
    expect(elapsedMinutes(outbound.start, outbound.end, east)).toBe(810);
    expect(elapsedMinutes(back.start, back.end, east)).toBe(710);
    expect(initialDay(trip, now)).toBe(endDate);
    expect(nowNext(trip, now)).toMatchObject({ now: { key: "back:start" }, next: { key: "back:end" }, minutesToNext: 20 });
    expect(dayRows(trip, endDate).map((r) => r.key)).toEqual(["back:start", "back:end"]);
    expect(phase(trip, now + 30 * 60_000)).toBe("after");
  });
  it("keeps two map stops for a leg and never substitutes its arrival for its origin", () => {
    expect(stopsFor(trip, endDate)).toMatchObject([
      { part: "start", place: { name: "Coast" } }, { part: "end", place: { name: "West" } },
    ]);
  });
  it("counts an outbound transit night without hiding missing stays or moving the reserved night", () => {
    const stays: Item[] = [["2027-04-18", "2027-04-20"], ["2027-04-20", "2027-04-23"], ["2027-04-23", endDate]].map(([date, to]) => ({
      id: date, kind: "stay", title: "Guesthouse", start: { date }, end: { date: to },
    }));
    stays[0].stay = { checkIn: { date: "2027-04-19", time: "00:25" } };
    const full = { ...trip, items: [...trip.items, ...stays] };
    expect(nights(full).map((n) => n.coverage)).toEqual(["transit", ...Array(7).fill("lodging")]);
    expect(missing(full)).toEqual([]);
    stays[2].maybe = true;
    expect(missing(full)).toEqual([{ kind: "nights", from: "2027-04-23", to: "2027-04-24", count: 2 }]);
    expect(nights({ ...trip, items: [{ ...outbound, maybe: true }] })[0].stay).toBeNull();
    expect(nights({ ...trip, items: [{ ...outbound, journey: { mode: "flight", overnight: false } }] })[0].stay).toBeNull();
  });
  it("does not silently shift a nonexistent or repeated wall time", () => {
    expect(instantOf({ date: "2027-03-14", time: "02:30" }, west)).toBeNull();
    const repeated = { date: "2027-11-07", time: "01:30", tz: west };
    expect(instantOf(repeated, east)).toBeNull();
    expect(instantOf({ ...repeated, fold: "later" }, east)! - instantOf({ ...repeated, fold: "earlier" }, east)!).toBe(3600000);
  });
});

describe("scheduled legs and connections", () => {
  const feeder: Item = {
    kind: "flight", title: "Airport connector", id: "feeder",
    start: { date: endDate, time: "07:25", tz: east }, end: { date: endDate, time: "11:05", tz: coast },
    journey: { mode: "flight", origin: { name: "Capital" }, destination: { name: "Coast" } },
  };
  const inbound: Item = {
    kind: "flight", title: "Second flight", id: "inbound",
    start: { date: "2027-04-18", time: "18:20", tz: east }, end: { date: "2027-04-18", time: "21:25", tz: east },
    journey: { mode: "flight", origin: { name: "East" }, destination: { name: "Lake" } },
  };
  it("calculates elapsed duration and buffers, independently of local clock order", () => {
    const all = { ...trip, items: [feeder, back, inbound, outbound] };
    expect(elapsedMinutes(inbound.start, inbound.end, east)).toBe(185);
    expect(elapsedMinutes(feeder.start, feeder.end, east)).toBe(220);
    expect(connections(all).map((c) => c.minutes)).toEqual([185, 95]);
    expect(scheduleWarnings(all)).toMatchObject([{ itemId: back.id, message: expect.stringMatching(/95 min.*bags/) }]);
  });
  it("compares arrival and departure stations and ignores a concurrent hotel or optional session", () => {
    const from: Item = { ...feeder, kind: "transport", journey: { mode: "train", destination: { name: "Riverside" } } };
    const to: Item = { ...back, kind: "transport", journey: { mode: "train", origin: { name: "Central" } } };
    expect(connections({ ...trip, items: [to, from] })[0].warning).toMatch(/Riverside.*Central/);
    const hotel: Item = { ...from, id: "hotel", kind: "stay", start: { date: startDate } };
    const collision = { ...from, id: "visit", start: { date: endDate, time: "08:00" }, kind: "activity" as const };
    expect(scheduleWarnings({ ...trip, items: [hotel, from, { ...collision, maybe: true }] })).toEqual([]);
    expect(scheduleWarnings({ ...trip, items: [from, collision] })).toMatchObject([{ itemId: "visit", otherId: from.id }]);
  });
  it("places pickups after the train without assigning an arrival from the target, preserving script on driver cards and in print", () => {
    const ride: Item = { kind: "transport", id: "ride", title: "Minivan", start: { date: endDate },
      journey: { afterId: "feeder", mode: "van", pickup: "Exit B", destination: { name: "West Hill 西山", address: "東路" },
        target: { date: endDate, time: "13:10", tz: east }, transfer: "<unsafe>" } };
    const travel = { ...trip, items: [ride, feeder, back] };
    const rows = dayRows(travel, endDate);
    expect(rows.map((r) => r.key)).toEqual(["feeder:start", "feeder:end", "ride:start", "back:start", "back:end"]);
    expect(rows[2].at).toBeNull();
    expect(driverText(ride)).toBe("West Hill 西山\n東路");
    const saved = offlineBookings(travel, "Today");
    expect(saved).toContain("West Hill 西山");
    expect(saved).toContain("Target arrival");
    expect(saved).not.toContain("<unsafe>");
  });
  it("preserves distinct endpoint pins and breaks road lines across flights and missing locations", () => {
    const leg: Item = { ...back, journey: { mode: "flight", origin: { name: "Coast", lat: 20, lng: 110 }, destination: { name: "West", lat: 36, lng: -120 } } };
    const sample = { ...trip, items: [leg] };
    const stops = stopsFor(sample, endDate);
    expect(stops.map((s) => s.key)).toEqual(["back:start", "back:end"]);
    expect(groundLine(stops)).toBeNull();
    expect(dayLegs(sample, endDate)).toEqual([]);
  });
  it("counts one price for an explicitly grouped ticket", () => {
    const legs = [feeder, back].map((i) => ({ ...i, journey: { ...i.journey!, bundleId: "return" },
      booking: { state: "booked" as const, price: { currency: "USD", amount: 411 } } }));
    expect(costs({ ...trip, items: legs })).toEqual([{ currency: "USD", booked: 411, toBook: 0 }]);
  });
});
