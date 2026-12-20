"use client";

import { useState } from "react";
import { costs } from "@/domain/derive";
import { balancesByCurrency, byDate, combinedBalances, everyone, homeCurrency, shareOf, splitNames, type Balances } from "@/domain/expenses";
import { repaymentMode } from "@/domain/repayment-mode";
import { formatMinor, formatMoney } from "@/domain/money";
import { formatDay } from "@/domain/time";
import type { Expense, Trip } from "@/domain/types";
import type { View } from "@/client/router";
import { useRates } from "@/client/rates";
import { useTrip } from "@/client/store";
import { Avatar } from "@/ui/badges";
import { Icon } from "@/ui/Icon";
import { btn, SectionTitle } from "@/ui/kit";
import { SyncLine } from "../SyncLine";
import { TodoNav } from "../todo/Todo";
import { ExpenseSheet } from "./ExpenseForm";
import { Repayments } from "./Repayments";

/*
 * Expenses: who paid what, where everyone stands, and the few payments that
 * square the group up. Balances are per currency (quetzales settle in
 * quetzales) unless the group picks "All in USD", which converts each
 * expense with the rate it was logged at.
 */

type Editing = { expense?: Expense } | null;

export function Expenses({ go }: { go: (v: View) => void }) {
  const { trip, me, tripId } = useTrip();
  const saved = useRates(tripId);
  const [editing, setEditing] = useState<Editing>(null);
  const list = trip.expenses ?? [];
  const names = everyone(trip, me);
  const home = homeCurrency(trip);
  const perCurrency = balancesByCurrency(list, names);
  const mixed = perCurrency.length > 1 || (perCurrency.length === 1 && perCurrency[0].currency !== home);
  const combined = mixed ? combinedBalances(list, home, saved?.rates, names) : null;
  // Several currencies: all in one first. Just one: that one first (exact, and what people pay back in), converted second.
  const currencies = perCurrency.map((b) => b.currency);
  const views = combined ? (currencies.length > 1 ? ["all", ...currencies] : [...currencies, "all"]) : currencies;
  const [picked, setPicked] = useState<string | null>(null);
  const mode = repaymentMode(list, home);
  const [olderMethod, setOlderMethod] = useState<"original" | "combined" | null>(null);
  const method = mode === "review" ? olderMethod : mode;
  const defaultView = method === "combined" && combined ? "all" : method === "original" ? currencies[0] : views[0];
  const shown = picked && views.includes(picked) ? picked : (defaultView ?? trip.currency);
  const current: Balances | null = shown === "all" ? combined : (perCurrency.find((b) => b.currency === shown) ?? null);
  const basis = shown === "all" || (!mixed && method === "combined") ? "combined" : "original";
  const otherMethod = mixed && (basis === "original" ? method === "combined" : method === "original");
  const missingRates = shown === "all" && !!combined && (combined.approximate > 0 || combined.left.length > 0);
  const canRepay = method !== null && !otherMethod && !missingRates;

  return (
    <div className="flex flex-col gap-6 px-4 pt-4 md:px-0">
      <TodoNav current="expenses" go={go} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="display-heading text-4xl leading-tight sm:text-5xl">Expenses</h1>
          <p className="text-base text-muted">Split bills, track balances and record repayments.</p>
        </div>
        <button type="button" onClick={() => setEditing({})} className={btn.primary}>
          <Icon name="plus" />
          Log expense
        </button>
      </header>

      {list.length === 0 ? (
        <section aria-labelledby="none-yet" className="flex flex-col gap-3">
          <h2 id="none-yet" className="text-lg font-bold">
            Nothing logged yet
          </h2>
          <p className="text-base text-muted">Log a dinner, a taxi or the park fees as you go, and this works out who owes whom, in any currency.</p>
          <p className="text-base text-muted">
            Or type it in Add or ask: <span className="font-semibold text-ink">“dinner 420 {trip.currency} paid by {names[1] ?? me} split all”</span>.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
          <div className="flex flex-col gap-8">
            {views.length > 1 && (
              <div role="radiogroup" aria-label="Show balances in" className="flex flex-wrap gap-1 rounded-xl bg-sunken p-1">
                {views.map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={shown === v}
                    onClick={() => setPicked(v)}
                    className={`min-h-11 flex-1 rounded-lg px-3 text-base font-semibold whitespace-nowrap ${shown === v ? "bg-surface font-bold text-ink shadow-lift ring-2 ring-accent" : "text-muted hover:text-ink"}`}
                  >
                    {v === "all" ? `All in ${home}` : `In ${v}`}
                  </button>
                ))}
              </div>
            )}
            {mode === "review" && !olderMethod && (
              <section aria-labelledby="repayment-method" className="flex flex-col gap-3 border-l-2 border-accent bg-sunken p-4">
                <h2 id="repayment-method" className="font-bold">How did your group settle earlier payments?</h2>
                <p className="text-base text-muted">This trip has earlier repayments in {home}. Choose how your group counted them so a friend who already paid is credited correctly.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btn.secondary} onClick={() => { setOlderMethod("original"); setPicked(currencies[0]); }}>Each currency separately</button>
                  <button type="button" className={btn.secondary} onClick={() => { setOlderMethod("combined"); setPicked("all"); }}>Together in {home}</button>
                </div>
              </section>
            )}
            {shown === "all" && combined && <ConvertNote combined={combined} source={saved?.source} />}
            {current && <Standing balances={current} me={me} showNet={canRepay} />}
            {current && canRepay && <Repayments key={shown} balances={current} basis={basis} rates={saved?.rates} chooseMethod={mixed && (mode === "open" || mode === "review")} />}
            {otherMethod && <p className="text-base text-muted">{method === "combined" ? `Your group records repayments together in ${home}. Open All in ${home} to see what’s left to pay.` : "Your group records repayments in the original currencies. Select a currency to see who owes whom."}</p>}
            {missingRates && !otherMethod && (
              <details className="border-y border-line py-2">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold">Review missing exchange rates</summary>
                <p className="py-2 text-base text-muted">
                  To settle together in {home}, each entry needs a saved rate. Open an entry to review the available rate and save it.
                  {method !== "combined" && " You can also settle in the original currencies."}
                </p>
                <ul className="max-h-56 overflow-y-auto">
                  {list.filter((entry) => entry.currency !== home && entry.fx?.to !== home).map((entry) => (
                    <li key={entry.id}>
                      <button type="button" className={btn.quiet} onClick={() => setEditing({ expense: entry })}>
                        {entry.title} · {formatMoney(entry.amount, entry.currency)}
                      </button>
                      {entry.fx && <span className="block px-3 text-sm text-muted">Rate saved in {entry.fx.to}.</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {mode === "review" && olderMethod && <button type="button" className={`${btn.quiet} self-start`} onClick={() => setOlderMethod(null)}>Reconsider how earlier payments were counted</button>}
          </div>
          <ExpenseList expenses={list} me={me} trip={trip} onOpen={(expense) => setEditing({ expense })} go={go} />
        </div>
      )}

      <Totals trip={trip} perCurrency={perCurrency} combined={combined} />
      <SyncLine />
      {editing && <ExpenseSheet expense={editing.expense} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** "+Q315 gets back", "−Q105 owes", "✓ Square": a mark and words, never color alone. */
export function StandingWords({ net, currency, you }: { net: number; currency: string; you?: boolean }) {
  if (net > 0)
    return (
      <span className="inline-flex items-center gap-1 font-bold text-ok">
        <span aria-hidden="true">↑</span>
        {you ? "You get back" : "Gets back"} <span className="tnum">{formatMinor(net, currency)}</span>
      </span>
    );
  if (net < 0)
    return (
      <span className="inline-flex items-center gap-1 font-bold text-todo">
        <span aria-hidden="true">↓</span>
        {you ? "You owe" : "Owes"} <span className="tnum">{formatMinor(-net, currency)}</span>
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 font-semibold text-muted">
      <Icon name="check" className="size-4" />
      {you ? "You're square" : "Square"}
    </span>
  );
}

function Standing({ balances, me, showNet }: { balances: Balances; me: string; showNet: boolean }) {
  const you = balances.people.find((p) => p.name === me);
  return (
    <section aria-labelledby="balances">
      <SectionTitle>
        <span id="balances">{showNet ? "Balances" : "Spending breakdown"}</span>
      </SectionTitle>
      {showNet && you && (
        <p className="mb-3 text-xl">
          <StandingWords net={you.net} currency={balances.currency} you />
        </p>
      )}
      <ul className="flex flex-col divide-y divide-line">
        {balances.people.map((p) => (
          <li key={p.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <Avatar name={p.name} />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-bold">{p.name === me ? `${p.name} (you)` : p.name}</span>
              <span className="tnum block text-sm text-muted">
                Paid {formatMinor(p.paid, balances.currency)}, share {formatMinor(p.share, balances.currency)}
              </span>
            </span>
            {showNet && <span className="text-base"><StandingWords net={p.net} currency={balances.currency} /></span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ConvertNote({ combined, source }: { combined: ReturnType<typeof combinedBalances>; source?: { name: string; url: string } }) {
  return (
    <div className="flex flex-col gap-1 px-1 text-sm text-muted">
      <p>Amounts use the exchange rate saved with each entry when available.</p>
      {combined.approximate > 0 && <p>{combined.approximate === 1 ? "One expense had no rate saved and uses" : `${combined.approximate} expenses had no rate saved and use`} the latest rate on this device.</p>}
      {combined.left.length > 0 && (
        <p className="font-semibold text-todo">
          {combined.left.length === 1 ? "One expense is" : `${combined.left.length} expenses are`} excluded from this estimate because a rate is unavailable. You can see each entry in its original currency.
        </p>
      )}
      {source && (
        <p>
          Rates by{" "}
          <a href={source.url} target="_blank" rel="noreferrer" className="font-semibold text-accent underline underline-offset-2">
            {source.name}
          </a>
          .
        </p>
      )}
    </div>
  );
}

function ExpenseList({ expenses, me, trip, onOpen, go }: { expenses: Expense[]; me: string; trip: Trip; onOpen: (e: Expense) => void; go: (v: View) => void }) {
  const sorted = byDate(expenses);
  const days = [...new Set(sorted.map((e) => e.date))];
  return (
    <section aria-labelledby="expense-list">
      <SectionTitle>
        <span id="expense-list">Logged</span>
      </SectionTitle>
      <div className="flex flex-col gap-4">
        {days.map((d) => (
          <div key={d}>
            <h3 className="text-sm font-bold text-muted">{formatDay(d)}</h3>
            <ul className="flex flex-col divide-y divide-line">
              {sorted
                .filter((e) => e.date === d)
                .map((e) => (
                  <ExpenseRow key={e.id} expense={e} me={me} trip={trip} onOpen={() => onOpen(e)} go={go} />
                ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** "Ana paid, split 4 ways": how an expense is shared, in a few words. */
export function splitWords(e: Expense, me: string): string {
  const names = splitNames(e.split).map((n) => (n === me ? "you" : n));
  const payer = e.paidBy === me ? "You paid" : `${e.paidBy} paid`;
  if (e.settlement) return `${payer} ${names.join(" and ")} back`;
  if (names.length === 1) return `${payer}, for ${names[0]}`;
  if (e.split.how === "equal") return `${payer}, split ${names.length} ways`;
  return `${payer}, ${e.split.how === "shares" ? "split by shares" : "set amounts"}`;
}

function ExpenseRow({ expense: e, me, trip, onOpen, go }: { expense: Expense; me: string; trip: Trip; onOpen: () => void; go: (v: View) => void }) {
  const { justChanged } = useTrip();
  const mine = shareOf(e, me);
  const item = e.itemId ? trip.items.find((i) => i.id === e.itemId) : null;
  return (
    <li className={`flex items-start gap-1 py-1 ${justChanged.has(e.id) ? "just-changed rounded-xl" : ""}`}>
      <button type="button" onClick={onOpen} className="flex min-h-12 min-w-0 flex-1 items-start gap-3 rounded-xl py-2 text-left hover:bg-sunken/60">
        <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl ${e.settlement ? "bg-ok-soft text-ok" : "bg-sunken text-muted"}`}>
          <Icon name={e.settlement ? "check" : "receipt"} className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-snug font-bold">{e.settlement ? "Paid back" : e.title}</span>
          <span className="block text-sm text-muted">{splitWords(e, me)}</span>
          {e.note && <span className="block truncate text-sm text-muted">{e.note}</span>}
        </span>
        <span className="shrink-0 text-right">
          <span className="tnum block text-base font-bold">{formatMoney(e.amount, e.currency)}</span>
          {!e.settlement && <span className="tnum block text-sm text-muted">{splitNames(e.split).includes(me) ? `Your share ${formatMinor(mine, e.currency)}` : "Not in it"}</span>}
        </span>
      </button>
      {item && (
        <button type="button" onClick={() => go({ tab: "item", itemId: item.id })} aria-label={`Open ${item.title}`} title={item.title} className="mt-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-accent hover:bg-sunken">
          <Icon name="link" className="size-4" />
        </button>
      )}
    </li>
  );
}

function Totals({ trip, perCurrency, combined }: { trip: Trip; perCurrency: Balances[]; combined: ReturnType<typeof combinedBalances> | null }) {
  const planned = costs(trip);
  const spending = perCurrency.filter((balance) => balance.count > 0);
  if (!perCurrency.length && !planned.length) return null;
  return (
    <section aria-labelledby="totals">
      <SectionTitle>
        <span id="totals">Totals</span>
      </SectionTitle>
      <dl className="flex flex-col gap-2 text-base">
        {perCurrency.length > 0 && (
          <div className="flex flex-wrap justify-between gap-x-3 py-1">
            <dt className="font-semibold text-muted">Spent so far</dt>
            <dd className="tnum text-right font-semibold">
              {spending.map((b) => formatMinor(b.spent, b.currency)).join(" + ") || formatMinor(0, homeCurrency(trip))}
              {combined && spending.length > 1 && combined.left.length === 0 && <span className="text-muted"> = about {formatMinor(combined.spent, combined.currency)}</span>}
            </dd>
          </div>
        )}
        {planned.map((t) => (
          <div key={t.currency} className="flex flex-wrap justify-between gap-x-3 py-1">
            <dt className="font-semibold text-muted">Reservations ({t.currency})</dt>
            <dd className="tnum text-right font-semibold">
              {formatMoney(t.booked, t.currency)} booked
              {t.toBook > 0 && <span className="text-muted">, {formatMoney(t.toBook, t.currency)} still to book</span>}
            </dd>
          </div>
        ))}
      </dl>
      {planned.length > 0 && <p className="mt-2 text-sm text-muted">Reservation prices are what&apos;s planned. Log what&apos;s actually paid, and by whom, to split it.</p>}
    </section>
  );
}
