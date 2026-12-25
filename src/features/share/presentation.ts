import { phase } from "@/domain/derive";
import { itemPhotoUrl, tripCoverUrl } from "@/domain/links";
import { daysBetween, formatDay, tripDates } from "@/domain/time";
import type { Item, Trip } from "@/domain/types";

type Access = { tripId: string; token: string };

/** Grant the same photo access to the guide and the slideshow. */
export function withAccess(src: string, access?: Access): string {
  return access && src.startsWith("/api/photo?") ? `${src}&trip=${encodeURIComponent(access.tripId)}&token=${access.token}` : src;
}

export type Slide = { photo: string; label: string; title: string; detail: string };

const MAX_STOPS = 8;

/** Pick something to see on each day first, then fill any room with other places and saved ideas. */
function featuredStops(trip: Trip) {
  const stops = trip.items.filter((item) => {
    if (item.freeTime || item.stage === "cancelled") return false;
    if (item.kind !== "activity" && item.kind !== "food" && item.kind !== "stay") return false;
    if (item.start && (item.start.date < trip.startDate || item.start.date > trip.endDate)) return false;
    return !/\b(TBD|TBA|unknown)\b/i.test(item.title);
  });
  const order = (item: Item) => item.start ? `${item.start.date} ${item.start.time ?? ""}` : "z";
  stops.sort((a, b) => order(a).localeCompare(order(b)));
  const picked: Item[] = [];
  const places = new Set<string>();
  const dates = new Set<string>();
  for (const onePerDay of [true, false]) {
    for (const stop of stops) {
      if (picked.length === MAX_STOPS) break;
      const date = stop.start?.date;
      if (onePerDay && (!date || dates.has(date))) continue;
      const place = (stop.place?.name || stop.title).trim().toLowerCase();
      if (places.has(place)) continue;
      picked.push(stop);
      places.add(place);
      if (date) dates.add(date);
    }
  }
  return picked.sort((a, b) => order(a).localeCompare(order(b)));
}

/** The public page passes a filtered trip. The private preview uses the member's existing session. */
export function presentation(trip: Trip, now: number, access?: Access): Slide[] {
  const { startDate, endDate } = trip;
  const days = daysBetween(startDate, endDate) + 1;
  const dates = tripDates(trip);
  const cover = withAccess(tripCoverUrl(trip), access);
  const slides = featuredStops(trip).map((item) => {
    const date = item.start?.date;
    const day = date ? `Day ${daysBetween(startDate, date) + 1} · ${formatDay(date)}` : "An idea for the trip";
    const place = item.place?.name?.trim();
    return {
      // Public trips exclude private thumbnails. Preview the same place photo in both views.
      photo: withAccess(itemPhotoUrl({ ...item, links: undefined }, trip), access),
      label: date && item.maybe ? `${day} · Maybe` : day,
      title: item.title,
      detail: place && place.toLowerCase() !== item.title.toLowerCase() ? place : "",
    };
  });
  return [
    { photo: cover, label: days === 1 ? "A day away" : `${days} days`, title: trip.name, detail: dates },
    ...slides,
    { photo: cover, label: dates, title: phase(trip, now) === "after" ? "Where to next?" : "Explore the itinerary", detail: trip.name },
  ];
}
