import { describe, expect, it } from "vitest";
import { parseExpenseAmount } from "./money";
import { parseExpense } from "./parse";

describe("manual expense amounts", () => {
  it.each([
    ["12,50", "EUR", 12.5],
    [",50", "USD", 0.5],
    ["1200", "JPY", 1200],
    ["1,200", "USD", 1200],
    ["1,234.56", "USD", 1234.56],
    ["1.234,56", "EUR", 1234.56],
    ["1\u202f234,56", "EUR", 1234.56],
    ["0,125", "KWD", 0.125],
    ["1.234", "KWD", 1.234],
    ["1,234,567", "KWD", 1234567],
  ] as const)("reads %s in %s", (text, currency, expected) => {
    expect(parseExpenseAmount(text, currency)).toBe(expected);
  });

  it.each([
    ["1,234", "KWD"], ["1.234", "USD"], ["12,50", "JPY"], ["1.2.3", "USD"],
    ["", "USD"], ["1 2", "USD"], ["1e3", "USD"], ["0x20", "USD"], ["-2", "USD"],
    ["1,23,45", "USD"], ["Infinity", "USD"],
  ])("rejects ambiguous or invalid %s in %s", (text, currency) => {
    expect(parseExpenseAmount(text, currency)).toBeNaN();
  });
});

it("reads the same amount in a one-line expense as in the manual form", () => {
  const trip = { startDate: "2026-11-25", endDate: "2026-11-28", tz: "Europe/Paris", currency: "EUR", people: ["Ana", "Sam"] };
  const context = { trip, nowMs: Date.parse("2026-11-26T12:00:00Z"), me: "Sam" };
  for (const [line, amount] of [
    ["dinner 12,50 EUR paid by Ana", 12.5],
    ["dinner €1.234,56 paid by Ana", 1234.56],
    ["dinner €1,234.56 paid by Ana", 1234.56],
    ["dinner EUR 1\u202f234,56 paid by Ana", 1234.56],
  ] as const) {
    expect(parseExpense(line, context)).toMatchObject({ title: "Dinner", amount, currency: "EUR", paidBy: "Ana" });
  }
  expect(parseExpense("dinner 7:30 paid by Ana", context)).toBeNull();
});
