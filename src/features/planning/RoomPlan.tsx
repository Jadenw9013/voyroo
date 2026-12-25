"use client";

import { useState } from "react";
import { useTrip } from "@/client/store";
import type { Item, Stay } from "@/domain/types";
import type { Op } from "@/domain/ops";
import { daysBetween, formatDay, formatTime } from "@/domain/time";
import { range } from "@/domain/budget";
import { toMinor } from "@/domain/money";
import { btn, field, label } from "@/ui/kit";

export function capacity(stay: Stay, count: number) {
  const beds = stay.beds?.reduce((n, b) => n + b.count, 0);
  return [
    beds ? beds + " physical bed" + (beds === 1 ? "" : "s") : "Bed count unknown",
    stay.occupancy
      ? stay.occupancy < count
        ? "Over capacity by " + (count - stay.occupancy)
        : "Sleeps " + stay.occupancy
      : "Confirm permitted occupancy",
    beds && beds < count ? "Sharing needs consent or more beds" : "",
    stay.requestedBeds ? stay.requestedBeds + " beds requested · Verify availability" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function RoomPlan({ item, count, done }: { item: Item; count: number; done: () => void }) {
  const { trip, apply } = useTrip();
  const [rooms, setRooms] = useState(item.stay?.rooms?.toString() || "");
  const [beds, setBeds] = useState(item.stay?.beds || []);
  const [occupancy, setOccupancy] = useState(item.stay?.occupancy?.toString() || "");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const nights = item.start && item.end ? Math.max(1, daysBetween(item.start.date, item.end.date)) : 1;
  const quotes =
    trip.estimates?.filter((q) => q.basis === "room-night" && !q.includedIn && (!q.itemId || q.itemId === item.id)) || [];
  const [id, setId] = useState(quotes.find((q) => q.itemId === item.id)?.id || "");
  const quote = quotes.find((q) => q.id === id);
  const quantity = Number(rooms || 1) * nights;
  const stay = {
    ...item.stay,
    rooms: rooms ? +rooms : undefined,
    occupancy: occupancy ? +occupancy : undefined,
    beds: beds.length ? beds : undefined,
  };
  async function save(form: FormData) {
    const text = (key: string) => String(form.get(key) || "").trim() || undefined;
    const next: Stay = {
      ...stay,
      unit: text("unit"),
      requestedBeds: Number(text("requestedBeds")) || undefined,
      terms: text("terms"),
      meals: text("meals"),
      sharing: text("sharing"),
    };
    const ops: Op[] = [{ op: "item.update", id: item.id, set: { stay: next } }];
    if (quote && rooms) ops.push({ op: "estimate.update", id: quote.id, set: { quantity, itemId: item.id } });
    setBusy(true);
    const result = await apply(ops, { confirmed: confirm, message: "Room plan saved" });
    setBusy(false);
    if (result.ok) done();
    else {
      setConfirm(!!result.needsConfirmation);
      setError(result.error);
    }
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save(new FormData(e.currentTarget));
      }}
    >
      <h3 className="display-heading text-2xl">{item.title}</h3>
      <p>
        {nights} night{nights !== 1 ? "s" : ""} · {item.start?.tz || trip.tz}
      </p>
      {(
        [
          ["Arrival", stay.checkIn ?? item.start],
          ["Departure", stay.checkOut ?? item.end],
        ] as const
      ).map(
        ([title, when]) =>
          when && (
            <p key={title}>
              {title} · {formatDay(when.date)} {when.time ? formatTime(when.time) : "Time open"}
            </p>
          ),
      )}
      <label className={label}>
        Room or unit
        <input name="unit" className={field} defaultValue={stay.unit} maxLength={300} />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={label}>
          Rooms
          <input type="number" className={field} min={1} max={500} value={rooms} onChange={(e) => setRooms(e.target.value)} />
        </label>
        <label className={label}>
          Permitted guests
          <input
            type="number"
            className={field}
            min={1}
            max={500}
            placeholder="Unknown"
            value={occupancy}
            onChange={(e) => setOccupancy(e.target.value)}
          />
        </label>
        <label className={label}>
          Beds requested
          <input type="number" className={field} min={1} max={500} name="requestedBeds" defaultValue={stay.requestedBeds} />
        </label>
      </div>
      <fieldset className="space-y-2">
        <legend className="font-semibold">Physical beds</legend>
        {beds.map((b, i) => (
          <div key={i} className="flex items-end gap-2">
            <label className={label + " min-w-0 grow"}>
              Type
              <input
                required
                value={b.type}
                className={field}
                onChange={(e) => setBeds(beds.map((a, j) => (i === j ? { ...a, type: e.target.value } : a)))}
              />
            </label>
            <label className={label + " w-20"}>
              Count
              <input
                type="number"
                min={1}
                max={500}
                required
                value={b.count || ""}
                className={field}
                onChange={(e) => setBeds(beds.map((a, j) => (i === j ? { ...a, count: +e.target.value } : a)))}
              />
            </label>
            <button
              type="button"
              className={btn.quiet}
              aria-label={"Remove bed type " + (i + 1)}
              onClick={() => setBeds(beds.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </div>
        ))}
        <button type="button" className={btn.secondary} onClick={() => setBeds([...beds, { type: "", count: 1 }])}>
          Add bed type
        </button>
        <p role="status" className="font-semibold text-todo">
          {capacity(stay, count)}
        </p>
      </fieldset>
      <label className={label}>
        Sharing requirements
        <input className={field} name="sharing" maxLength={300} defaultValue={stay.sharing} />
      </label>
      <p className="text-muted">Trip editors can read this plan. Ask about personal preferences in private responses.</p>
      <label className={label}>
        Included meals
        <input name="meals" className={field} maxLength={300} defaultValue={stay.meals} />
      </label>
      <label className={label}>
        Refund and payment terms
        <textarea name="terms" className={field} maxLength={5000} defaultValue={stay.terms} />
      </label>
      {quotes.length ? (
        <label className={label}>
          Price per room per night
          <select className={field} value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Keep existing estimate</option>
            {quotes.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>Add a per-room, per-night estimate in Budget to compare room plans.</p>
      )}
      {quote && (
        <p aria-live="polite" className="border-l-2 border-accent pl-3 font-semibold">
          {rooms && quote.low !== undefined
            ? quantity +
              " room nights · " +
              range(
                toMinor(quote.low * quantity, quote.currency),
                toMinor((quote.high ?? quote.low) * quantity, quote.currency),
                quote.currency,
              ) +
              " " +
              quote.currency +
              " group estimate"
            : "Enter rooms and a rate to see the total."}
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <button type="submit" className={btn.primary} disabled={busy}>
        {confirm ? "Confirm room changes" : "Save room plan"}
      </button>
    </form>
  );
}
