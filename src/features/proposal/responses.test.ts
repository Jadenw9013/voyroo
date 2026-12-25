import { describe, expect, it } from "vitest";
import type { OwnerView, ProposalReply } from "@/domain/proposal";
import { activityCounts, responseCounts, matchesFilter, invitationText, taskSuggestion, safeTask } from "./responses";

function makeReply(i: number, status: "in" | "maybe" | "out"): ProposalReply {
  return {
    id: String(i), rosterId: String(i), answer: { name: "Ana", status, note: "Private message" },
    version: 1, revision: 1, updatedAt: 0, needsReview: false, confirmed: false, confirmationReview: false, resolved: false, withdrawn: false,
  };
}
const roster: OwnerView["roster"] = Array.from({ length: 7 }, (_, i) => ({ id: String(i), name: "Ana", path: null }));

describe("organizer response accounting and handoffs", () => {
  it("keeps roster, missing, response and confirmed counts independent", () => {
    const replies = (["in", "in", "in", "maybe", "maybe", "out"] as const).map((status, i) => makeReply(i, status));
    expect(responseCounts({ replies, roster })).toEqual({ invited: 7, replied: 6, in: 3, maybe: 2, out: 1, waiting: 1, reconfirm: 0, confirmed: 0 });
    replies[3].answer.status = "in";
    replies.slice(0, 4).forEach(r => { r.confirmed = true; });
    expect(responseCounts({ replies, roster })).toMatchObject({ replied: 6, in: 4, maybe: 1, out: 1, waiting: 1, confirmed: 4 });
    delete replies[3].rosterId;
    replies[0].withdrawn = true;
    replies[1].needsReview = true;
    expect(responseCounts({ replies, roster })).toMatchObject({ replied: 5, waiting: 3, reconfirm: 1, confirmed: 2 });
    expect(responseCounts({ replies, roster: [] }).waiting).toBeNull();
  });

  it("separates unanswered questions, reconfirmation and withdrawn responses", () => {
    const response = makeReply(1, "maybe");
    expect(matchesFilter(response, "question")).toBe(true);
    expect(matchesFilter({ ...response, resolved: true }, "question")).toBe(false);
    expect(matchesFilter({ ...response, needsReview: true }, "review")).toBe(true);
    expect(matchesFilter({ ...response, withdrawn: true }, "maybe")).toBe(false);
  });

  it("never auto-fills personal information into a message or group task", () => {
    const r = makeReply(0, "in");
    r.contextLabel = "Private context";
    expect(taskSuggestion(r)).not.toMatch(/Private|Ana/);
    expect(safeTask("Check the transport options", r)).toBe(true);
    expect(safeTask("Ask Ana about it", r)).toBe(false);
    expect(safeTask("Check the Private message", r)).toBe(false);
    expect(safeTask("Message ana@example.test", r)).toBe(false);
    const text = invitationText("Island trip", "https://example.test/r/trip#token", true);
    expect(text).not.toMatch(/Ana|Private|edit|passcode/i);
    expect(text).toContain("https://example.test/r/trip#token");
  });
});

it("counts only explicit current preferences per activity and keeps legacy answers separate", () => {
  const make = (id: number): ProposalReply => ({
    ...makeReply(id, "in"),
    answer: { name: "Ana", status: "in", activities: { r1_a: "Yes", r2_b: "No" } },
  });
  const first = make(0);
  const maybe = make(1);
  maybe.answer.activities = { r1_a: "Maybe" };
  const legacy = makeReply(2, "in");
  legacy.answer.shoot = "Yes";
  const out = make(3);
  out.answer.status = "out";
  expect(matchesFilter(first, "shoot")).toBe(true);
  expect(matchesFilter(legacy, "shoot")).toBe(true);
  expect(matchesFilter({ ...first, withdrawn: true }, "shoot")).toBe(false);
  expect(activityCounts([first, maybe, legacy, out, { ...make(4), withdrawn: true }, { ...make(5), needsReview: true }]))
    .toEqual(new Map([["r1_a", { Yes: 1, Maybe: 1, No: 0 }], ["r2_b", { Yes: 0, Maybe: 0, No: 1 }]]));
});
