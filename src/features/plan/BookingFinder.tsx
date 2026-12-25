"use client";

import { useId, useState } from "react";
import type { View } from "@/client/router";
import { useTrip } from "@/client/store";
import { formatDay } from "@/domain/time";
import type { Item } from "@/domain/types";
import { KindChip, KIND_LABEL, StatusPill } from "@/ui/badges";
import { Icon } from "@/ui/Icon";
import { field } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";
import { BookingImport } from "../bookings/BookingImport";
import { OfflineBookings } from "../bookings/OfflineBookings";
import { whenLabel } from "../shared";

export function BookingTools({ compact = false }: { compact?: boolean }) {
  const heading = useId();
  const { trip } = useTrip();
  const [expanded, setExpanded] = useState(!compact);
  return (
    <section aria-labelledby={heading} className="@container">
      <h2 id={heading} className="display-heading text-3xl leading-tight">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="flex min-h-11 w-full items-center justify-between gap-2 text-left hover:text-accent"
        >
          Booking tools
          <Icon name="chevronDown" className={`size-5 ${expanded ? "rotate-180" : ""}`} />
        </button>
      </h2>
      {expanded ? (
        <ul className="mt-3 grid divide-y divide-line border-t border-line @[42rem]:grid-cols-2 @[42rem]:divide-x @[42rem]:divide-y-0">
          <li className="min-w-0"><BookingImport showDetails /></li>
          <li className="min-w-0"><OfflineBookings /></li>
          {trip.items.some((i) => i.start && !i.maybe && i.stage !== "cancelled") && <li className="min-w-0 @[42rem]:col-span-2 @[42rem]:border-t @[42rem]:border-line"><OfflineBookings calendar /></li>}
        </ul>
      ) : <p className="text-base text-muted">Import an email or save bookings offline.</p>}
    </section>
  );
}

const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function matches(item: Item, terms: string[]) {
  const fields = [
    item.title, item.kind, KIND_LABEL[item.kind], item.place?.name, item.place?.address,
    item.booking?.source, item.booking?.confirmation, item.booking?.by, item.city, item.stay?.unit,
    item.journey?.service, item.journey?.pickup, item.journey?.origin?.name, item.journey?.destination?.name,
    item.journey?.origin?.address, item.journey?.destination?.address, item.journey?.departureTerminal, item.journey?.arrivalTerminal,
    item.start?.date, item.start && formatDay(item.start.date),
    item.end?.date, item.end && formatDay(item.end.date),
  ];
  const text = normalize(fields.join(" "));
  return terms.every((term) => text.includes(term));
}

/** The query and confirmation numbers stay on this device, including when offline. */
export function BookingFinder({ onClose, go }: { onClose: () => void; go: (view: View) => void }) {
  const { trip } = useTrip();
  const [query, setQuery] = useState("");
  const [bookingsOnly, setBookingsOnly] = useState(trip.items.some((item) => item.booking));
  const [copyStatus, setCopyStatus] = useState<{ id: string; message: string } | null>(null);
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const results = trip.items
    .filter((item) => (!bookingsOnly || item.booking) && (!terms.length || matches(item, terms)))
    .sort((a, b) => (a.start?.date ?? "9999").localeCompare(b.start?.date ?? "9999")
      || (a.start?.time ?? "24:00").localeCompare(b.start?.time ?? "24:00"));

  async function copy(id: string, confirmation: string) {
    try {
      await navigator.clipboard.writeText(confirmation);
      setCopyStatus({ id, message: "Confirmation copied" });
    } catch {
      setCopyStatus({ id, message: "Select the code above to copy it." });
    }
  }

  return (
    <Sheet open title="Find in trip" onClose={onClose} wide aboveContent={
      <div className="flex flex-col gap-2">
        <label className="relative">
          <Icon name="search" className="absolute top-3 left-3 size-5 text-muted" />
          <input
            type="search"
            aria-label="Find a place or booking"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, address, booking code…"
            autoComplete="off"
            className={`${field} pl-10`}
          />
        </label>
        <div className="flex flex-wrap items-center gap-x-4">
          {[true, false].map((bookings) => (
            <button
              key={String(bookings)}
              type="button"
              aria-pressed={bookingsOnly === bookings}
              onClick={() => setBookingsOnly(bookings)}
              className={`min-h-11 border-b-2 font-semibold ${bookingsOnly === bookings ? "border-accent text-ink" : "border-transparent text-muted"}`}
            >
              {bookings ? "Bookings" : "All stops"}
            </button>
          ))}
          <span role="status" className="ml-auto text-sm text-muted">{results.length} {results.length === 1 ? "result" : "results"}</span>
        </div>
      </div>
    }>
      {results.length === 0 && (
        <p className="pb-5 text-base text-muted">
          {bookingsOnly ? "No matching bookings. Try All stops to include ideas and places without reservations." : terms.length ? "No matches. Try another name or date." : "Save a stop or import a booking to find it here."}
        </p>
      )}
      <ul className="mb-5 divide-y divide-line">
        {results.map((item) => {
          const code = item.booking?.confirmation;
          return (
            <li key={item.id} className="py-2">
              <button
                type="button"
                onClick={() => { onClose(); go({ tab: "item", itemId: item.id }); }}
                className="flex w-full items-start gap-3 py-2 text-left hover:bg-sunken"
              >
                <KindChip kind={item.kind} />
                <span className="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
                  <span className="text-base text-muted">{whenLabel(item.start, trip)}</span>
                  <span className="text-lg leading-snug font-semibold">{item.title}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-base text-muted">
                    {item.booking && <StatusPill status={item.booking.state} plain />}
                    {item.booking?.source ?? item.place?.name ?? item.place?.address}
                  </span>
                </span>
                <Icon name="chevronRight" className="mt-2 size-4 text-muted" />
              </button>
              {code && (
                <div className="ml-12 flex flex-wrap items-center gap-x-3">
                  <span className="tnum font-semibold wrap-anywhere select-all">{code}</span>
                  <button type="button" onClick={() => void copy(item.id, code)} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent hover:underline">
                    <Icon name="copy" className="size-4" />
                    Copy code
                    <span className="sr-only"> for {item.title}</span>
                  </button>
                  {copyStatus?.id === item.id && <span role="status" className="text-sm">{copyStatus.message}</span>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <BookingTools />
    </Sheet>
  );
}
