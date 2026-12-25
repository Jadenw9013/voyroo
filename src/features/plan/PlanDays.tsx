"use client";

import { useState } from "react";
import { useClock } from "@/client/hooks";
import type { View } from "@/client/router";
import { useTrip } from "@/client/store";
import { dayCity } from "@/domain/journey";
import { dayRows, tripToday } from "@/domain/derive";
import { formatDay, weekday, monthDay } from "@/domain/time";
import type { Item } from "@/domain/types";
import { Icon } from "@/ui/Icon";
import { btn, field, label } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";
import { rowTitle, timeLabel } from "../shared";
import { BookingFinder } from "./BookingFinder";

export function PlanDays({ days, go }: { days: string[]; go: (view: View) => void }) {
  const [open, setOpen] = useState<"date" | "search" | null>(null);

  function jump(date: string) {
    setOpen(null);
    // Let the dialog restore its trigger's focus before moving focus to the day.
    requestAnimationFrame(() => {
      document.getElementById(`day-${date}-title`)?.focus({ preventScroll: true });
      document.getElementById(`day-${date}`)?.scrollIntoView({ block: "start" });
    });
  }

  return (
    <div className="sticky top-[calc(3.75rem+env(safe-area-inset-top))] z-20 -mt-6 flex items-stretch justify-between gap-2 border-b border-line bg-canvas py-1 md:top-[calc(4rem+env(safe-area-inset-top))]">
      <button type="button" className="inline-flex min-h-11 items-center gap-2 font-semibold text-ink hover:text-accent" onClick={() => setOpen("date")}>
        <Icon name="today" className="size-5 text-accent" />
        Jump to day
        <Icon name="chevronDown" className="hidden size-4 min-[360px]:block" />
      </button>
      <button type="button" className="inline-flex min-h-11 items-center gap-2 font-semibold text-ink hover:text-accent" onClick={() => setOpen("search")}>
        <Icon name="search" className="size-5 text-accent" />
        Find bookings
      </button>
      {open === "date" && (
        <Sheet open title="Jump to day" onClose={() => setOpen(null)}>
          <Dates days={days} onPick={jump} />
        </Sheet>
      )}
      {open === "search" && <BookingFinder go={go} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Dates({ days, onPick }: { days: string[]; onPick: (date: string) => void }) {
  const { trip, syncedAt } = useTrip();
  const today = tripToday(trip, useClock(syncedAt));
  const cities = [...new Set(trip.items.filter((i) => i.start && i.city && i.stage !== "cancelled").map((i) => i.city!))];
  return (
    <>{cities.length > 1 && <nav aria-label="Jump to city" className="mb-3 flex flex-wrap gap-2">
      {cities.map((city) => {
        const date = days.find((d) => trip.items.some((i) => i.start?.date === d && i.city === city && i.stage !== "cancelled"));
        return date ? <button key={city} type="button" className={btn.secondary} onClick={() => onPick(date)}>{city}</button> : null;
      })}
    </nav>}
    <ul className="divide-y divide-line">
      {days.map((date, index) => {
        const rows = dayRows(trip, date);
        return (
          <li key={date}>
            <button type="button" onClick={() => onPick(date)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-sunken">
              <span className="flex min-w-16 flex-col text-muted">
                <span className="text-sm">{weekday(date)}</span>
                <span className="display-heading text-xl text-ink">{monthDay(date)}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">{date === today && "Today · "}Day {index + 1} · {dayCity(trip, date) || formatDay(date)}</span>
                <span className="block truncate text-base text-muted">{rows.length ? rows.map(rowTitle).join(" · ") : "Open day"}</span>
              </span>
              <Icon name="chevronRight" className="size-4 text-muted" />
            </button>
          </li>
        );
      })}
    </ul></>
  );
}

/** Choose from the real itinerary before committing an idea to the group's plan. */
export function ScheduleIdea({ item, days, onClose }: { item: Item; days: string[]; onClose: () => void }) {
  const { trip, apply } = useTrip();
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const rows = date ? dayRows(trip, date) : [];

  function pick(next: string) {
    setDate(next);
    setConfirm(false);
    setError("");
  }

  async function save() {
    if (saving || !days.includes(date)) return;
    setSaving(true);
    const result = await apply(
      [{ op: "item.update", id: item.id, set: { start: { date, ...(time ? { time } : {}) } } }],
      { confirmed: confirm, message: `Added “${item.title}” to ${formatDay(date)}` },
    );
    if (result.ok) onClose();
    else {
      setError(result.error);
      setConfirm(!!result.needsConfirmation);
      setSaving(false);
    }
  }

  return (
    <Sheet open title="Add to itinerary" onClose={onClose} aboveContent={<p className="text-lg font-bold wrap-anywhere">{item.title}</p>}>
      {!date ? (
        <Dates days={days} onPick={pick} />
      ) : (
        <form className="flex min-w-0 flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <button type="button" onClick={() => pick("")} className="flex min-h-11 items-center justify-between gap-2 text-left font-semibold text-accent">
            <Icon name="back" className="size-4" />
            <span className="flex-1">Change day</span>
            <span className="text-ink">{formatDay(date)}</span>
          </button>
          {rows.length ? (
            <ul aria-label="Already planned" className="divide-y divide-line border-y border-line">
              {rows.map((row) => (
                <li key={row.key} className="grid grid-cols-[6rem_1fr] gap-3 py-2 text-base wrap-anywhere">
                  <span className="tnum text-muted">{timeLabel(row.when, trip) ?? "Anytime"}</span>
                  <span>{rowTitle(row)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-base text-muted">Nothing else planned that day.</p>}
          <label className={label}>
            Time (optional)
            <input type="time" value={time} onChange={(event) => { setTime(event.target.value); setConfirm(false); setError(""); }} className={field} />
          </label>
          {error && <p role="alert" className="text-base font-semibold text-danger">{error}</p>}
          <button type="submit" className={btn.primary} disabled={saving || !days.includes(date)}>
            {confirm ? "Confirm booking date" : `Add to ${formatDay(date)}`}
          </button>
        </form>
      )}
    </Sheet>
  );
}
