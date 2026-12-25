import { endpointName, journeyDuration, modeLabel } from "./journey";
import { dayRows, stayOn, tripDays } from "./derive";
import { instantOf } from "./time";
import type { Booking, Trip, When } from "./types";

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const when = (value: When | null | undefined, zone: string) => value ? `${value.date}${value.time ? ` ${value.time}` : ""} (${value.tz ?? zone}${value.fold ? ", " + value.fold : ""})` : "Not specified";

/** A standalone document with no scripts, remote fonts, images or network dependencies. */
export function offlineBookings(trip: Trip, savedAt: string): string {
  const row = (label: string, value?: string) => value ? `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>` : "";
  const bookings = trip.items.filter((item) => item.booking || (item.start && (item.journey || item.kind === "stay"))).sort((a, b) => {
    const start = instantOf(a.start, trip.tz);
    const next = instantOf(b.start, trip.tz);
    return start !== null && next !== null ? start - next : (a.start?.date ?? "9999").localeCompare(b.start?.date ?? "9999");
  });
  const itinerary = tripDays(trip).map((date) => {
    const stay = stayOn(trip, date);
    const entries = dayRows(trip, date).map(({ item, part, when: at }) => {
      const destination = endpointName(item, part);
      const label = part === "end" ? item.kind === "stay" ? "Check out · " : "Arrive · " : "";
      const finish = part === "start" && !item.journey && item.kind !== "stay" && item.end?.date === date && item.end.time ? "–" + item.end.time : "";
      const time = at.time ? at.time + finish + " · " + (at.tz ?? trip.tz) : "Time to confirm";
      const text = [time, label + item.title, item.maybe ? "Optional" : "", destination].filter(Boolean).join(" · ");
      return `<li>${escape(text)}</li>`;
    }).join("");
    return `<section><h2>${escape(date)}</h2>${entries ? "<ol>" + entries + "</ol>" : "<p>Free day</p>"}${stay ? "<p>Overnight · " + escape(stay.title) + "</p>" : ""}</section>`;
  }).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${escape(trip.name)} — saved bookings</title><style>body{font:18px/1.5 system-ui,sans-serif;max-width:48rem;margin:0 auto;padding:24px;color:#172e30;background:#faf9f5}article{border:1px solid #bac6bf;border-radius:12px;padding:20px;margin:20px 0;break-inside:avoid}h1,h2{line-height:1.2}dt{font-size:14px;color:#455956;margin-top:12px}dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}small{color:#455956}section{border-top:1px solid #bac6bf;margin:24px 0}ol{padding-left:1.3em}li{margin:.5em 0;overflow-wrap:anywhere}@media print{body{background:white;padding:0}}</style></head><body><h1>${escape(trip.name)}</h1><p>Offline booking details</p><small>Saved ${escape(savedAt)}. This copy does not update automatically. Keep it private: it contains your booking references. Booking websites and maps need a connection.</small>${bookings.map((item) => {
    const b: Partial<Booking> = item.booking ?? {};
    const journey = item.journey;
    const status = item.stage === "cancelled" ? "Canceled" : item.booking?.state === "booked" ? "Booked" : item.stage === "requested" ? "Quote requested" : item.booking?.state === "todo" ? "Still to book" : "Proposed";
    const route = journey ? [
      row("Travel", [modeLabel[journey.mode], journey.service, journeyDuration(item, trip.tz)].filter(Boolean).join(" · ")),
      row("From", endpointName(item, "start")), row("Departure address", journey.origin?.address),
      row("To", endpointName(item, "end")), row("Arrival address", journey.destination?.address),
      row("Target arrival", journey.target && when(journey.target, trip.tz)), row("Pickup", journey.pickup),
      row("Transfer", journey.transfer), row("Shared ticket", journey.bundleId),
    ].join("") : "";
    return `<article><h2>${escape(item.title)}</h2><dl>${row("Reservation", status)}${route}${row("Unit", item.stay?.unit)}${row("Planned arrival", item.stay?.checkIn && when(item.stay.checkIn, trip.tz))}${row("Planned departure", item.stay?.checkOut && when(item.stay.checkOut, trip.tz))}${row("Booked through", b.source)}${row("Confirmation number", b.confirmation)}${row("Starts / check-in", when(item.start, trip.tz))}${row("Ends / check-out", item.end ? when(item.end, trip.tz) : undefined)}${row("Place", item.place?.name)}${row("Address", item.place?.address)}${row("Price", b.price ? `${b.price.amount} ${b.price.currency}` : undefined)}${row("Booked by", b.by)}${row("Booking notes", b.note)}${row("Phone", item.contact?.phone)}${row("Booking URL", b.url)}${row("Notes", item.notes)}</dl></article>`;
  }).join("") || "<p>No bookings saved yet.</p>"}<h2>Day by day</h2>${itinerary}</body></html>`;
}
