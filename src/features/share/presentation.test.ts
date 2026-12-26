import { describe, expect, it } from "vitest";
import type { Item } from "@/domain/types";
import { publicTrip } from "@/server/preview";
import { seedTrip } from "@/server/seed";
import { presentation } from "./presentation";

const trip = seedTrip();
const access = { tripId: trip.id, token: "test-token" };
const before = Date.parse("2026-11-01T00:00:00Z");

describe("trip slides", () => {
  it("matches the member preview to the public slides without copying booking or conversation data", () => {
    const stop: Item = {
      id: "tour",
      title: "Lake tour",
      kind: "activity",
      notes: "Private note",
      booking: { state: "booked", confirmation: "Private booking" },
      links: [
        {
          id: "saved",
          kind: "youtube",
          url: "https://youtube.com/Private",
          image: "https://example.com/private.jpg",
          addedAt: 0,
        },
      ],
    };
    const source = { ...trip, items: [stop] };
    const preview = presentation(source, before);
    const shared = presentation(publicTrip(source), before, access);
    expect(shared[1].photo).toMatch(/&trip=guatemala&token=test-token$/);
    expect(JSON.stringify(preview)).not.toMatch(/Private|\/thumb|token=/i);
    expect(JSON.stringify(shared)).not.toMatch(/Private|\/thumb/i);
    expect(shared.map(({ photo, ...rest }) => ({ ...rest, photo: photo.split("&trip=")[0] }))).toEqual(preview);
  });

  it("caps the story at eight stops, gives each day a turn and skips placeholders and repeated places", () => {
    const items: Item[] = Array.from({ length: 12 }, (_, index) => ({
      id: String(index),
      kind: "activity",
      title: `Visit ${index}`,
      start: { date: trip.startDate },
    }));
    items.push(
      { ...items[0], id: "same" },
      { ...items[0], id: "unknown", title: "TBD" },
      { ...items[0], id: "last", title: "Market day", start: { date: trip.endDate } },
    );
    const slides = presentation({ ...trip, items }, before);
    expect(slides).toHaveLength(10);
    expect(slides.at(-2)?.title).toBe("Market day");
    expect(slides.at(-1)?.title).toBe("Explore the itinerary");
    expect(slides.filter((slide) => slide.title === "Visit 0")).toHaveLength(1);
    expect(slides.some((slide) => slide.title === "TBD")).toBe(false);
  });

  it("handles a short trip that crosses New Year, even with no stops yet", () => {
    const source = { ...trip, items: [], startDate: "2026-12-31", endDate: "2027-01-01" };
    const slides = presentation(source, Date.parse("2027-02-01T12:00:00Z"));
    expect(slides).toHaveLength(2);
    expect(slides[0].detail).toBe("Dec 31, 2026 – Jan 1, 2027");
    expect(slides[1].title).toBe("Where to next?");
  });
});

it("pairs the map with public experiences, ignoring hotels, bag drops and personal appointments", () => {
  const items: Item[] = ["Check in", "Bag drop", "Dental checkup", "Waterfront walk", "Evening market"].map((title, i) => ({
    id: "internal-" + i,
    title,
    kind: i === 0 ? "stay" : "activity",
    start: { date: trip.startDate, time: "12:00" },
    place: { name: title, lat: 10 + i, lng: 72 },
    notes: "member-only",
  }));
  const slides = presentation({ ...trip, items }, before);
  expect(slides.map((s) => s.type)).toEqual(["cover", "route", "stop", "stop", "end"]);
  expect(slides[1].points?.map((p) => p.lat)).toEqual([13, 14]);
  expect(slides[2].time).toBe("12:00 PM");
  expect(JSON.stringify(slides)).not.toMatch(/internal-|check in|bag drop|dental|member-only/i);
});

it("doesn't invent a pin for an unknown venue and preserves ideas as ideas", () => {
  const items: Item[] = [
    { kind: "activity", title: "Walking tour", id: "tour", place: { name: "A little lane", lat: 0, lng: 0 } },
  ];
  const slides = presentation({ ...trip, items }, before);
  expect(slides[1].type).toBe("stop");
  expect(slides[1].label).toMatch(/idea/i);
  expect(slides[1].point).toBeUndefined();
});
