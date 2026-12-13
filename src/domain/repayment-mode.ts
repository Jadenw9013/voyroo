import type { Expense } from "./types";

/** Once a group starts paying back, everyone uses the same ledger for subsequent payments. */
export function repaymentMode(expenses: Expense[], home: string): "open" | "original" | "combined" | "review" {
  const payments = expenses.filter((entry) => entry.settlement);
  const chosen = payments.find((payment) => payment.settlementBasis)?.settlementBasis;
  if (chosen) return chosen;
  if (!payments.length) return "open";
  // Older records include the cash currency, but a home-currency payment could
  // have settled either one bill or a balance converted from several currencies.
  if (payments.some((payment) => payment.currency === home) && expenses.some((entry) => entry.currency !== home)) return "review";
  return payments.some((payment) => payment.currency !== home) ? "original" : "open";
}
