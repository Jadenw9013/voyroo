import { expect, it } from "vitest";
import { defaultProposalSettings, projectProposal, ProposalSettingsSchema } from "./pitch";
import { proposalCover, proposalPhoto } from "./proposalMedia";
import { cityPoint } from "./storyGeography";
import type { Trip } from "./types";

const trip: Trip = {
  id: "thailand",
  schema: 2,
  name: "An island weekend",
  destination: "Krabi, Thailand",
  startDate: "2032-05-05",
  endDate: "2032-05-08",
  tz: "Asia/Bangkok",
  currency: "THB",
  people: ["Sam"],
  todos: [],
  cover: "https://example.test/private-reservation.jpg",
  items: [
    {
      id: "trip",
      title: "Kayak in Ao Thalane",
      kind: "activity",
      start: { date: "2032-05-05" },
      place: { address: "Private address", lat: 40.123456, lng: -50.123456 },
    },
    { id: "stay", title: "Railay Beach", kind: "stay", start: { date: "2032-05-06" } },
    { id: "other", title: "Hike", kind: "activity", start: { date: "2032-05-07" }, notes: "Maya Bay" },
  ],
};

it("matches local scenes to the organizer-approved labels and never reads private trip images or pins", () => {
  const editor = defaultProposalSettings(trip);
  const p = projectProposal(trip, editor);
  expect(editor.cover).toBe("destination");
  expect(proposalCover(p)?.label).toBe("Krabi, Thailand");
  const [kayak, stay, other] = p.stops;
  const image = proposalPhoto(p, kayak)!;
  expect(image.src).toMatch(/^\/places\/[a-z-]+\.jpg$/);
  expect(cityPoint(image.label)).toMatchObject({ lat: 8.14, lng: 98.75 });
  expect(proposalPhoto(p, stay)).toBeUndefined();
  expect(proposalPhoto(p, other)).toBeUndefined();
  expect(proposalPhoto(p, { ...other, title: "Maya Bay" })).toBeUndefined();
  expect(proposalPhoto(p, { ...kayak, id: "unpublished" })).toBeUndefined();
  expect(JSON.stringify(p)).not.toMatch(/private|https?:|lat"|lng"|Maya Bay/i);
  expect(ProposalSettingsSchema.safeParse({ ...editor, cover: trip.cover }).success).toBe(false);
});

it("uses an edited public title and does not keep the prior image when an activity is removed", () => {
  const settings = defaultProposalSettings(trip);
  const p = projectProposal(trip, { ...settings, stops: [{ id: "trip", title: "Railay Beach" }] });
  expect(proposalPhoto(p, p.stops[0])?.label).toBe("Railay Beach");
  const empty = projectProposal(trip, { ...settings, stops: [] });
  expect(proposalPhoto(empty, p.stops[0])).toBeUndefined();
});

it("avoids unrelated stock imagery while retaining explicit cover choices", () => {
  expect(defaultProposalSettings({ ...trip, destination: "A remote cove" }).cover).toBe("route");
  const route = ["Krabi, Thailand"];
  for (const cover of ["route", "lake", "volcano", "sunset"] as const) {
    expect(proposalCover({ route, cover })).toBeUndefined();
  }
  expect(proposalCover({ route, cover: "wing" })?.src).toBe("/flight-sunset-wing.jpg");
  expect(proposalCover({ route: ["Lake Atitlán"], cover: "lake" })?.src).toBe("/lake-atitlan-hero.jpg");
  expect(proposalCover({ route: [], cover: "destination" })).toBeUndefined();
});
