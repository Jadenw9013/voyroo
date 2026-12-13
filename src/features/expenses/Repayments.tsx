"use client";

import { useState } from "react";
import { useTrip } from "@/client/store";
import { fxFor, homeCurrency, settlement, settleUp, type Balances, type Rates, type Transfer } from "@/domain/expenses";
import { newId } from "@/domain/ids";
import { formatMinor, fromMinor, parseExpenseAmount, toMinor } from "@/domain/money";
import { todayIn } from "@/domain/time";
import { Icon } from "@/ui/Icon";
import { btn, field, label, SectionTitle } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";

type Payment = { transfer: Transfer; fromNet: number; toNet: number };

export function Repayments({ balances, basis, rates, chooseMethod }: {
  balances: Balances; basis: "original" | "combined"; rates?: Rates; chooseMethod: boolean;
}) {
  const { trip, me, apply } = useTrip();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const plan = settleUp(balances.people, balances.currency);
  const net = (name: string) => balances.people.find((p) => p.name === name)?.net ?? 0;
  const { currency } = balances;
  const amount = parseExpenseAmount(value, currency);
  const minor = toMinor(amount, currency);
  const valid = !!payment && minor > 0 && minor <= payment.transfer.amount && amount <= 10_000_000 && fromMinor(minor, currency) === amount;
  const changed = !!payment && (net(payment.transfer.from) !== payment.fromNet || net(payment.transfer.to) !== payment.toNet);

  function open(t: Transfer) {
    setPayment({ transfer: t, fromNet: net(t.from), toNet: net(t.to) });
    setValue(String(Math.min(fromMinor(t.amount, currency), 10_000_000)));
    setError("");
  }

  async function record() {
    if (!payment || !valid || changed || saving) return;
    setSaving(true);
    try {
      const fx = fxFor(currency, homeCurrency(trip), rates);
      const result = await apply([{
        op: "expense.add",
        expense: settlement({ ...payment.transfer, amount: minor }, { id: newId("e"), date: todayIn(trip.tz), by: me, at: Date.now(), fx }),
        expectedPayment: { fromNet: payment.fromNet, toNet: payment.toNet, ...(basis === "combined" ? { basis } : {}) },
      }]);
      if (result.ok) setPayment(null);
      else setError(result.error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="settle-up">
      <SectionTitle><span id="settle-up">Settle up</span></SectionTitle>
      {plan.length === 0 ? (
        <p className="flex items-center gap-2 text-base text-muted">
          <Icon name="check" className="size-4" /> {basis === "combined" ? "Everyone’s square." : `Everyone’s square in ${currency}.`}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {plan.map((t) => (
            <li key={JSON.stringify([t.from, t.to])} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <p className="min-w-0 text-base">
                <strong>{t.from === me ? "You" : t.from}</strong> {t.from === me ? "pay" : "pays"} <strong>{t.to === me ? "you" : t.to}</strong> <strong className="tnum">{formatMinor(t.amount, currency)}</strong>
              </p>
              <button type="button" onClick={() => open(t)} className={btn.secondary}>Record payment</button>
            </li>
          ))}
        </ul>
      )}
      {payment && (
        <Sheet open title="Record payment" onClose={() => setPayment(null)}>
          <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void record(); }}>
            <p className="text-base"><strong>{payment.transfer.from}</strong> is paying back <strong>{payment.transfer.to}</strong>. Record the amount already sent.</p>
            <label className={label}>
              Amount paid ({currency})
              <input data-autofocus value={value} onChange={(event) => setValue(event.target.value)} inputMode="decimal" autoComplete="off" className={`${field} tnum text-lg`} />
            </label>
            <p aria-live="polite" className="text-base text-muted">
              {valid
                ? `Remaining on this payment: ${formatMinor(payment.transfer.amount - minor, currency)}`
                : `Enter an amount greater than zero, up to ${formatMinor(Math.min(payment.transfer.amount, toMinor(10_000_000, currency)), currency)}.`}
            </p>
            {chooseMethod && <p className="text-sm text-muted">{basis === "combined" ? `Your group will settle all currencies together in ${currency}.` : "Your group will settle each currency separately."}</p>}
            {(changed || error) && <p role="alert" className="text-base text-danger">{changed ? "These balances changed. Close this payment to see the latest amount." : error}</p>}
            <button type="submit" disabled={!valid || changed || saving} className={btn.primary}>{saving ? "Recording…" : "Save payment"}</button>
          </form>
        </Sheet>
      )}
    </section>
  );
}
