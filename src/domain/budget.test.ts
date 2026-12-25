import { it, expect } from "vitest";
import { seedTrip } from "@/server/seed";
import { budget, shares } from "./budget";
import type { Trip, Estimate } from "./types";

const make = (...estimates: Estimate[]): Trip => ({
  ...seedTrip(),
  items: [],
  expenses: [],
  estimates,
  plannedCount: 6,
  homeCurrency: "USD",
});
const suite = { id: "a", title: "Suite", currency: "USD", low: 215, high: 355, quantity: 2, basis: "room-night" as const };
it("reconciles indivisible nightly charges to the cent", () => {
  const [total] = budget(make(suite), 6);
  expect(total.high).toBe(71000);
  expect(shares(total.high, 6)).toEqual([11834, 11834, 11833, 11833, 11833, 11833]);
  expect(shares(total.low, 6).reduce((a, b) => a + b)).toBe(43000);
});
it("isolates opted-in prices, included fares, missing rates and planning conversions", () => {
  const trip = make(
    suite,
    { ...suite, id: "b", optional: true, basis: "person", low: 45, high: 45, quantity: 1 },
    { ...suite, id: "c", currency: "JPY", includedIn: "a" },
    { ...suite, id: "d", currency: "EUR" },
  );
  expect(budget(trip, 6)).toHaveLength(2);
  expect(budget(trip, 6)[0]).toMatchObject({ low: 43000, high: 71000, optionalLow: 0 });
  const [selected] = budget(trip, 6, { b: 3 });
  expect(selected).toMatchObject({ low: 56500, high: 84500, optionalLow: 13500 });
  trip.planningFx = [{ from: "USD", to: "EUR", rate: 0.8, on: "2028-07-12" }];
  expect(budget(trip, 6, {}, true)).toMatchObject([{ low: 96750, high: 159750 }]);
});
it("replaces an allowance with one booking across legs and subtracts the deposit only once", () => {
  const trip = make({ ...suite, itemId: "first", bundleId: "ticket" });
  trip.items = ["first", "second"].map((id) => ({
    id,
    title: id,
    kind: "flight",
    journey: { mode: "flight", bundleId: "ticket" },
    booking: { state: "booked", price: { currency: "USD", amount: 830 } },
  }));
  trip.expenses = [false, true].map((settlement, i) => ({
    id: "e" + i,
    itemId: "second",
    title: "Partial",
    paidBy: "Jo",
    amount: 110,
    currency: "USD",
    date: "2028-07-01",
    split: { how: "equal", among: ["Jo"] },
    addedAt: 0,
    ...(settlement ? { settlement: true as const } : {}),
  }));
  expect(budget(trip, 6)).toMatchObject([{ low: 83000, high: 83000, paid: 11000 }]);
});

it("marks an unrepresentable exchange calculation as missing instead of displaying a rounded or infinite total", () => {
  const trip = make({ ...suite, currency: "EUR", quantity: 10000, low: 9000000, high: 10000000 });
  trip.planningFx = [{ from: "USD", to: "EUR", rate: 0.00000001, on: "2028-07-12" }];
  const [t] = budget(trip, 6, {}, true);
  expect(t).toMatchObject({ low: 0, high: 0, missing: 1 });
  expect(t.lines[0].low).toBeUndefined();
});
