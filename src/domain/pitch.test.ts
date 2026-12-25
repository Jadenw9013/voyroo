import { expect, it } from "vitest";
import { seedTrip } from "@/server/seed";
import { defaultProposalSettings, projectProposal } from "./pitch";
import { personalEstimate } from "@/features/proposal/story";

it("filters names inside labels and prices typed without a currency symbol", () => {
  const trip = { ...seedTrip(), people: ["Jules Sample"], items: [] };
  const settings = defaultProposalSettings(trip);
  const guest = projectProposal(trip, {
    ...settings,
    title: "Walk with Jules Sample",
    summary: "Jules’s birthday",
    caveat: "Activity costs 125 per guest",
  });
  expect(JSON.stringify(guest)).not.toMatch(/Jules|125/);
});

it("projects only the guest's selected priced activities and no amounts when hidden", () => {
  const stops = ["Walk", "Boat"].map((title, i) => ({ id: "stop" + i, title, kind: "activity" as const, maybe: true }));
  const trip = {
    ...seedTrip(),
    people: ["Jules"],
    items: stops,
    estimates: stops.map((s, i) => ({
      id: "cost" + i,
      title: s.title,
      currency: "USD",
      basis: "person" as const,
      low: i ? 25 : 80,
      itemId: s.id,
      optional: true,
    })),
  };
  const settings = defaultProposalSettings(trip);
  const guest = projectProposal(trip, { ...settings, showBudget: true });
  expect(personalEstimate(guest, { [guest.stops[0].id]: "No", [guest.stops[1].id]: "Yes" })).toBe("$25 USD");
  expect(personalEstimate(projectProposal(trip, settings))).toBeUndefined();
});
