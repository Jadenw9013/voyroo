import { describe, expect, it } from "vitest";
import { defaultProposalSettings, type Proposal } from "@/domain/pitch";
import { optionalActivities } from "@/domain/proposalOptions";
import type { ProposalReply } from "@/domain/proposal";
import type { Trip } from "@/domain/types";
import { proposalDiff, reviewedProjection } from "./proposalProjection";

const trip: Trip = {
  id: "test-trip", name: "A city break", schema: 2, destination: "Venice", startDate: "2035-05-01",
  endDate: "2035-05-04", tz: "Europe/Rome", currency: "EUR", people: ["Lucia"], todos: [],
  notes: "PRIVATE-TRIP-NOTE", plannedCount: 3, expenses: [], cover: "https://test.invalid/PRIVATE-COVER",
  items: [
    { id: "personal-name", title: "Museum", kind: "activity", start: { date: "2035-05-01", time: "10:30" },
      notes: "PRIVATE-RAW-NOTES", booking: { state: "booked", confirmation: "PRIVATE-BOOKING", price: { amount: 78654, currency: "EUR" } },
      place: { address: "PRIVATE-LOCATION", lat: 90, lng: 150 }, contact: { email: "private@example.test" },
      who: "Lucia", links: [{ id: "site", url: "https://example.test/PRIVATE-LINK", kind: "booking", addedAt: 0 }],
      comments: [{ by: "Lucia", at: 0, id: "comment", text: "PRIVATE-DISCUSSION" }] },
    { id: "suite", title: "PRIVATE-STAY", kind: "stay", start: { date: "2035-05-01" }, end: { date: "2035-05-04" } },
    { id: "boat", title: "Boat ride", kind: "activity", start: { date: "2035-05-02" }, maybe: true },
  ],
  estimates: [
    { id: "museum-ticket", title: "Entry", itemId: "personal-name", currency: "EUR", basis: "person", low: 12, high: 24 },
    { id: "ferry", title: "Optional boat ticket", itemId: "boat", currency: "EUR", basis: "person", optional: true, low: 18 },
  ],
};
const defaults = defaultProposalSettings(trip);
const initial = reviewedProjection(trip, { ...defaults, showBudget: true })!;
const yes: ProposalReply = {
  id: "test", version: 1, revision: 1, updatedAt: 1, answer: { name: "A", status: "in", shoot: "Yes" },
  confirmed: false, needsReview: false, confirmationReview: false, resolved: false, withdrawn: false,
};

describe("approved proposal boundaries", () => {
  it("round-trips local wall times, hides private labels and shares only approved estimates", () => {
    const hidden = reviewedProjection(trip, { ...defaults, title: "Lucia", summary: "PRIVATE-RAW-NOTES", caveat: "https://example.test" })!;
    expect(hidden.budget).toBeUndefined();
    expect(hidden.stops.find(s => s.title === "Museum")!.time).toBe("10:30");
    expect(initial.budget?.[0]).toMatchObject({ low: 3600, high: 7200, currency: "EUR", basis: 3 });
    expect(initial.budget?.[0].lines[1]).toMatchObject({ optional: true, low: 1800 });
    for (const result of [initial, hidden]) {
      expect(JSON.stringify(result)).not.toMatch(/Lucia|PRIVATE-|78654|personal-name|example\.test|pickup|room assignment|comments|receipts/);
    }
  });

  it("rejects missing zone, invalid daylight-saving deadlines and body copies of private information", () => {
    const deadline = { date: "2035-03-25", time: "02:15" };
    expect(reviewedProjection(trip, { ...defaults, deadline })).toBeNull();
    expect(reviewedProjection(trip, { ...defaults, deadline: { ...deadline, tz: "Europe/Rome" } })).toBeNull();
    expect(reviewedProjection(trip, { ...defaults, summary: "About PRIVATE-TRIP-NOTE" })).toBeNull();
  });

  it("does not reconfirm typos, ordering, headlines, unanswered invitations or withdrawn replies", () => {
    const next = structuredClone(initial);
    next.stops.find(s => s.title === "Museum")!.title = "Musemu";
    next.stops.reverse();
    next.title = "Invitation";
    next.budget![0].lines.reverse();
    expect(proposalDiff(initial, next).affects(yes)).toBe(false);
    const later = proposalDiff(initial, { ...initial, endDate: "2035-05-07" });
    expect(later.affects(yes)).toBe(true);
    expect(later.affects({ ...yes, answer: { name: "B", status: "out" } })).toBe(false);
    expect(later.affects({ ...yes, withdrawn: true })).toBe(false);
  });

  it("reconfirms required activities, dates, estimate changes and nights, limiting optional changes to interested people", () => {
    const changed = (edit: (p: Proposal) => void) => {
      const p = structuredClone(initial);
      edit(p);
      return proposalDiff(initial, p);
    };
    expect(changed(p => { p.stops.find(s => s.title === "Museum")!.time = "12:30"; }).affects(yes)).toBe(true);
    expect(changed(p => { p.stops.find(s => s.kind === "stay")!.endDate = "2035-05-03"; }).affects(yes)).toBe(true);
    expect(changed(p => { p.budget![0].low += 1000; }).affects(yes)).toBe(true);
    const optional = changed(p => { p.budget![0].lines.find(l => l.optional)!.low = 2100; });
    expect(optional.affects(yes)).toBe(true);
    expect(optional.affects({ ...yes, answer: { ...yes.answer, shoot: "No" } })).toBe(false);
  });
});

it("limits optional price, timing and minimum changes to guests interested in the affected option", () => {
  const first = structuredClone(initial);
  const boat = first.stops.find(s => s.optional)!;
  const dance = { ...boat, id: "rother_activity", title: "Dance class" };
  first.stops.push(dance);
  const guest = (a: "Yes" | "No" | "Maybe", b: "Yes" | "No" | "Maybe") =>
    ({ ...yes, answer: { name: "A", status: "in" as const, activities: { [boat.id]: a, [dance.id]: b } } });
  const check = (edit: (p: Proposal) => void) => {
    const next = structuredClone(first);
    edit(next);
    const diff = proposalDiff(first, next);
    expect(diff.affects(guest("Yes", "No"))).toBe(true);
    expect(diff.affects(guest("Maybe", "No"))).toBe(true);
    expect(diff.affects(guest("No", "Yes"))).toBe(false);
    expect(diff.affects(yes)).toBe(true);
  };
  check(p => { p.stops.find(s => s.id === boat.id)!.time = "14:15"; });
  check(p => { p.budget![0].lines.find(l => l.optional)!.minPeople = 4; });
  check(p => { p.budget![0].lines.find(l => l.optional)!.groupRate = true; });
  check(p => { p.budget!.push({ currency: "JPY", low: 0, high: 0, basis: 3, note: "", lines: [
    { id: "rboattax_123", itemId: boat.id, title: "Tax", optional: true, currency: "JPY", low: 45, high: 45 },
  ] }); });
});

it("labels per-person and group supplements from approved estimates only", () => {
  const options = optionalActivities(initial);
  expect(options).toEqual([{ id: initial.stops.find(s => s.optional)!.id, title: "Boat ride", date: "2035-05-02", supplement: "+€18 EUR each" }]);
  expect(optionalActivities(reviewedProjection(trip, defaults)!)[0].supplement).toBe("");
  const shared = structuredClone(trip);
  const boat = shared.estimates![1];
  boat.basis = "vehicle";
  boat.low = 50;
  boat.high = 75;
  boat.minPeople = 3;
  expect(optionalActivities(reviewedProjection(shared, { ...defaults, showBudget: true })!)[0].supplement)
    .toBe("+€50–€75 EUR group total · Minimum 3");
  delete boat.low;
  delete boat.high;
  expect(optionalActivities(reviewedProjection(shared, { ...defaults, showBudget: true })!)[0].supplement)
    .toBe("Price needed · Minimum 3");
});
