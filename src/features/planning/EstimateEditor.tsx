"use client";

import { useState } from "react";
import { useTrip } from "@/client/store";
import { bases } from "@/domain/budget";
import { newId } from "@/domain/ids";
import { parseExpenseAmount } from "@/domain/money";
import type { Estimate, Item } from "@/domain/types";
import { btn, field, label } from "@/ui/kit";

const opt = (form: FormData, key: string) => String(form.get(key) || "").trim() || undefined;
export function EstimateEditor({ line, item, done }: { line?: Estimate; item?: Item; done: () => void }) {
  const { trip, apply } = useTrip();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState(false);
  const [basis, setBasis] = useState<Estimate["basis"]>(line?.basis || "person");
  async function save(form: FormData) {
    const currency = String(form.get("currency")).toUpperCase();
    const amount = (name: string) => (opt(form, name) ? parseExpenseAmount(opt(form, name)!, currency) : undefined);
    const low = amount("low"),
      high = amount("high");
    if (
      [low, high].some((n) => n !== undefined && (!Number.isFinite(n) || n < 0)) ||
      (high !== undefined && (low === undefined || high < low))
    ) {
      setError("Check both amounts, their order and currency precision.");
      return;
    }
    const next = {
      title: String(form.get("title")).trim(),
      currency,
      low,
      high,
      basis,
      quantity: Number(form.get("quantity")),
      category: opt(form, "category"),
      scope: opt(form, "scope"),
      source: opt(form, "source"),
      checkedOn: opt(form, "checkedOn"),
      note: opt(form, "note"),
      optional: form.has("optional"),
      itemId: opt(form, "itemId"),
      bundleId: opt(form, "bundleId"),
      includedIn: opt(form, "includedIn"),
      minPeople: opt(form, "minPeople") ? Number(form.get("minPeople")) : undefined,
    };
    const changes = Object.fromEntries(
      Object.entries(next)
        .filter(([k, v]) => line?.[k as keyof Estimate] !== v)
        .map(([k, v]) => [k, v ?? null]),
    );
    if (line && !Object.keys(changes).length) {
      done();
      return;
    }
    setBusy(true);
    const result = await apply([
      line ? { op: "estimate.update", id: line.id, set: changes } : { op: "estimate.add", estimate: { ...next, id: newId("e") } },
    ]);
    setBusy(false);
    if (result.ok) done();
    else setError(result.error);
  }
  const choices = trip.items.filter((i) => i.stage !== "cancelled" || i.id === line?.itemId);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save(new FormData(e.currentTarget));
      }}
      className="space-y-4"
    >
      <p>Leave prices blank for an unknown amount. Enter the first amount alone for a fixed price.</p>
      <label className={label}>
        Estimate name
        <input required name="title" className={field} maxLength={200} defaultValue={line?.title || item?.title} />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={label}>
          Currency
          <input
            required
            name="currency"
            className={field}
            pattern="[a-zA-Z]{3}"
            maxLength={3}
            defaultValue={line?.currency || trip.homeCurrency || trip.currency}
          />
        </label>
        <label className={label}>
          Amount or low
          <input name="low" inputMode="decimal" className={field} defaultValue={line?.low} />
        </label>
        <label className={label}>
          High (optional)
          <input name="high" inputMode="decimal" className={field} defaultValue={line?.high} />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Price basis
          <select className={field} value={basis} onChange={(e) => setBasis(e.target.value as Estimate["basis"])}>
            {Object.entries(bases).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {basis === "room-night"
            ? "Room nights (rooms × nights)"
            : basis.includes("day")
              ? "Days"
              : basis === "vehicle"
                ? "Vehicles"
                : "Quantity"}
          <input
            name="quantity"
            type="number"
            required
            min={1}
            max={10000}
            defaultValue={line?.quantity ?? 1}
            className={field}
          />
        </label>
      </div>
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input type="checkbox" className="size-5 accent-accent" name="optional" defaultChecked={line?.optional ?? item?.maybe} />
        Optional · Exclude from the base price
      </label>
      <label className={label}>
        Linked booking or stop
        <select name="itemId" className={field} defaultValue={line?.itemId || item?.id || ""}>
          <option value="">No linked stop</option>
          {choices.map((i) => (
            <option key={i.id} value={i.id}>
              {i.title} {i.start?.date}
            </option>
          ))}
        </select>
      </label>
      <details>
        <summary className="min-h-11 cursor-pointer py-2 font-bold text-accent">
          Source, inclusions &amp; price conditions
        </summary>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            Category
            <input name="category" className={field} maxLength={200} defaultValue={line?.category} />
          </label>
          <label className={label}>
            Paid by or people covered
            <input name="scope" className={field} maxLength={300} defaultValue={line?.scope} />
          </label>
          <label className={label}>
            Source
            <input name="source" className={field} maxLength={300} defaultValue={line?.source} />
          </label>
          <label className={label}>
            Checked on
            <input type="date" name="checkedOn" className={field} defaultValue={line?.checkedOn} />
          </label>
          <label className={label}>
            Minimum travelers
            <input type="number" min={1} max={500} name="minPeople" className={field} defaultValue={line?.minPeople} />
          </label>
          <label className={label}>
            Shared ticket ID
            <input name="bundleId" pattern="[a-z0-9][a-z0-9_\\-]{0,63}" className={field} defaultValue={line?.bundleId} />
          </label>
          <label className={label}>
            Already included in
            <select name="includedIn" className={field} defaultValue={line?.includedIn || ""}>
              <option value="">Count separately</option>
              {trip.estimates
                ?.filter((e) => e.id !== line?.id)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
            </select>
          </label>
          <label className={label}>
            Terms or exclusions
            <textarea name="note" className={field} maxLength={5000} defaultValue={line?.note} />
          </label>
        </div>
      </details>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={btn.primary}>
          Save estimate
        </button>
        <button type="button" className={btn.quiet} onClick={done}>
          Cancel
        </button>
        {line && (
          <button
            type="button"
            className={btn.danger}
            disabled={busy}
            onClick={async () => {
              if (!remove) {
                setRemove(true);
                return;
              }
              setBusy(true);
              const res = await apply([{ op: "estimate.remove", id: line.id }]);
              setBusy(false);
              if (res.ok) done();
              else setError(res.error);
            }}
          >
            {remove ? "Confirm removal" : "Remove estimate"}
          </button>
        )}
      </div>
    </form>
  );
}
