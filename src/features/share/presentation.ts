import { phase } from "@/domain/derive";
import { hasCoords, localityOf, validLatLng } from "@/domain/geo";
import { itemPhotoUrl, tripCoverUrl } from "@/domain/links";
import { placePhoto } from "@/domain/placePhotos";
import { cityPoint, type StoryPoint } from "@/domain/storyGeography";
import { daysBetween, formatDay, formatTime, tripDates } from "@/domain/time";
import type { Item, Trip } from "@/domain/types";

type Access = { tripId: string; token: string };

/** Grant the same photo access to the guide and the slideshow. */
export function withAccess(src: string, access?: Access): string {
  return access && src.startsWith("/api/photo?")
    ? src + "&trip=" + encodeURIComponent(access.tripId) + "&token=" + access.token
    : src;
}

export type Slide = {
  type: "cover" | "route" | "stop" | "end";
  photo: string;
  caption?: string;
  label: string;
  title: string;
  detail: string;
  date?: string;
  time?: string;
  point?: StoryPoint;
  points?: StoryPoint[];
};

const MAX_STOPS = 8;
export function storyCandidate(item: Item) {
  if (item.freeTime || item.stage === "cancelled" || !item.title.trim()) return false;
  const description = [item.title, item.place?.name].join(" ");
  if (
    /\b(?:TBD|TBA|unknown|dental|dentist|hospital|doctor|clinic|check[- ]?up|specialist|medical|appointment|passport|immigration|embassy|pharmacy|surgery|treatment)\b/i.test(
      description,
    )
  )
    return false;
  if (
    /\b(?:check[- ]?(?:in|out)|(?:bag(?:gage)?s?|luggage) (?:drop|storage|pick)|(?:drop|store|collect|pick up)(?: off)? (?:the )?(?:bags?|luggage)|airport transfer|layover|boarding|backup|plan b)\b/i.test(
      description,
    )
  )
    return false;
  return (
    ["activity", "food", "stay"].includes(item.kind) ||
    (item.kind === "transport" && /\b(boat|kayak|cruise|sail|gondola|scenic|longtail)\b/i.test(description))
  );
}

function scene(item: Item, trip: Trip) {
  return placePhoto({
    title: item.title,
    place: item.place?.name,
    near: item.city || localityOf(item.place) || undefined,
    dest: trip.destination,
    kind: item.kind,
  });
}

function location(item: Item, index: number, caption?: string) {
  if (item.kind === "stay") return cityPoint(item.city ?? "");
  const place = item.place;
  if (hasCoords(place) && validLatLng(place.lat, place.lng)) {
    return { id: "stop-" + index, name: place.name?.trim() || item.title, lat: place.lat, lng: place.lng };
  }
  return (
    cityPoint(place?.name ?? "") ?? cityPoint(caption ?? "") ?? cityPoint(item.city ?? "") ?? cityPoint(localityOf(place) ?? "")
  );
}

const order = (item: Item) => (item.start ? item.start.date + " " + (item.start.time ?? "") : "z");
function featuredStops(trip: Trip) {
  const candidates = trip.items.filter(
    (item) => storyCandidate(item) && (!item.start || (item.start.date >= trip.startDate && item.start.date <= trip.endDate)),
  );
  // Avoid turning the story into a list of reservations. Keep a lodging-only trip usable.
  const experiences = candidates.filter((item) => item.kind !== "stay");
  const pool = experiences.length ? experiences : candidates.slice(0, 1);
  const ranked = pool
    .map((item) => {
      const photo = scene(item, trip);
      const score = (photo ? 8 : 0) + (location(item, 0, photo?.label) ? 2 : 0) + (item.start ? 4 : 0) - (item.maybe ? 16 : 0);
      return { item, photo, score };
    })
    .sort((a, b) => b.score - a.score || order(a.item).localeCompare(order(b.item)));
  const picked: Item[] = [];
  const used = new Set<string>();
  const dates = new Set<string>();
  for (const onePerDay of [true, false]) {
    for (const { item, photo } of ranked) {
      if (picked.length === MAX_STOPS) break;
      const date = item.start?.date;
      if (onePerDay && (!date || item.maybe || dates.has(date))) continue;
      const keys = [photo?.src, item.title, item.place?.name].flatMap((s) => (s?.trim() ? [s.trim().toLowerCase()] : []));
      if (keys.some((k) => used.has(k))) continue;
      picked.push(item);
      keys.forEach((k) => used.add(k));
      if (date) dates.add(date);
    }
  }
  return picked.sort((a, b) => order(a).localeCompare(order(b)));
}

/** Public guide and private preview both use the same public fields. No links, private thumbnails, IDs or notes. */
export function presentation(trip: Trip, now: number, access?: Access): Slide[] {
  const { startDate, endDate } = trip;
  const days = daysBetween(startDate, endDate) + 1;
  const dates = tripDates(trip);
  const src = tripCoverUrl(trip);
  const cover =
    src.startsWith("/api/photo?") || src.startsWith("/places/")
      ? (placePhoto({ kind: "destination", dest: trip.destination, title: trip.name }) ??
        placePhoto({ kind: "destination", dest: trip.name }))
      : undefined;
  const points: StoryPoint[] = [];
  const slides = featuredStops(trip).map((item, i): Slide => {
    const date = item.start?.date;
    const day = date ? "Day " + (daysBetween(startDate, date) + 1) + " · " + formatDay(date) : "An idea for the trip";
    const photo = scene(item, trip);
    const place = item.place?.name?.trim();
    let point = location(item, i, photo?.label);
    if (point) {
      const found = points.find((p) => p.lat === point?.lat && p.lng === point?.lng);
      if (found) point = found;
      else points.push(point);
    }
    const detail = [place, item.city].find((t) => t && !item.title.toLowerCase().includes(t.toLowerCase()));
    return {
      type: "stop",
      photo: photo?.src ?? withAccess(itemPhotoUrl({ ...item, links: undefined }, trip), access),
      caption: photo?.label,
      label: date && item.maybe ? day + " · Maybe" : day,
      date,
      time: item.start?.time ? formatTime(item.start.time) : undefined,
      title: item.title,
      detail: detail || "",
      point,
    };
  });
  const overview: Slide[] =
    points.length > 1
      ? [
          {
            type: "route",
            title: "On the map",
            label: "Trip overview",
            detail: "",
            photo: "",
            points,
          },
        ]
      : [];
  return [
    {
      type: "cover",
      photo: cover?.src ?? withAccess(src, access),
      caption: cover?.label,
      label: days === 1 ? "A day away" : days + " days",
      title: trip.name,
      detail: dates,
      date: startDate,
      points,
    },
    ...overview,
    ...slides,
    {
      type: "end",
      photo: "",
      label: dates,
      title: phase(trip, now) === "after" ? "Where to next?" : "Explore the itinerary",
      detail: trip.name,
      date: startDate,
      points,
    },
  ];
}
