import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GuestView, OwnerView } from "@/domain/proposal";
import type { Trip } from "@/domain/types";

const { jar } = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({ cookies: async () => ({
  get: (name: string) => jar.has(name) ? { name, value: jar.get(name)! } : undefined,
  getAll: () => [...jar].map(([name, value]) => ({ name, value })),
  set: (name: string, value: string) => void jar.set(name, value),
}) }));
import * as guest from "@/app/api/r/[tripId]/route";
import * as organizer from "@/app/api/t/[tripId]/proposal/route";
import { defaultProposalSettings, ProposalSchema, ProposalSettingsSchema } from "@/domain/pitch";
import { z } from "zod";
import { writeAccount, writeSession } from "./auth";
import { getStore, setStoreForTests } from "./db";
import { MemoryBackend, TripStore } from "./store";

const trip: Trip = {
  schema: 2, id: "islands", name: "Island break", destination: "Islands",
  startDate: "2032-05-05", endDate: "2032-05-08", tz: "Europe/Lisbon", currency: "EUR",
  people: ["Zelda"], items: [{ id: "beach", kind: "activity", title: "Beach hike", start: { date: "2032-05-06", time: "10:30" },
    place: { address: "PRIVATE-LOCATION-1" }, notes: "PRIVATE-LOCATION-2", booking: { state: "booked", confirmation: "TOPSECRET", price: { currency: "EUR", amount: 98765 } },
  }], notes: "PRIVATE-NOTES", todos: [], cover: "https://example.test/PRIVATE.jpg",
};
const owner = { id: "a".repeat(64), name: "Zelda", email: "zelda@example.test" };
const ctx = (tripId = trip.id) => ({ params: Promise.resolve({ tripId }) });
const req = (body?: unknown, headers: Record<string, string> = {}) => new Request("https://example.test/api", {
  method: body ? "POST" : "GET", headers: { host: "example.test", origin: "https://example.test", "content-type": "application/json", ...headers },
  body: body ? JSON.stringify(body) : undefined,
});
const key = () => crypto.randomUUID();
const tokenOf = (path: string) => path.split("#")[1];
const adminRequest = async (body?: unknown) => (body ? organizer.POST : organizer.GET)(req(body), ctx());
async function admin(body?: unknown): Promise<OwnerView> {
  await writeAccount(owner);
  const result = await adminRequest(body);
  if (!result.ok) throw new Error(`Organizer request returned ${result.status}: ${await result.text()}`);
  expect(result.headers.get("cache-control")).toContain("no-store");
  return result.json();
}
async function publish() {
  return admin({ action: "publish", key: key(), version: 0, tripVersion: 1, settings: { ...defaultProposalSettings(trip), questions: ["note", "pto"] } });
}
const fingerprints = new Map<string, string>();
async function visit(path: string, body?: unknown, headers: Record<string, string> = {}, id = trip.id) {
  const cookie = () => [...jar].find(([name]) => name.startsWith("respond_"))?.[1] ?? "";
  const data = body ? { browser: fingerprints.get(cookie()), ...body } : undefined;
  const route = id === trip.id ? path.split("#")[0].split("/").at(-1) || "unknown" : id;
  const response = await (body ? guest.POST : guest.GET)(req(data, { "X-Proposal-Token": tokenOf(path), ...headers }), ctx(route));
  if (!body && response.status === 200) fingerprints.set(cookie(), (await response.clone().json()).browser);
  return response;
}
async function view(path: string, body?: unknown): Promise<GuestView> {
  const result = await visit(path, body);
  if (!result.ok) throw new Error(`Guest request returned ${result.status}: ${await result.text()}`);
  return result.json();
}
const respond = (note = "PRIVATE-REPLY") => ({ action: "respond", revision: 1, key: key(), version: 0, answer: { name: "Alex", status: "in", note } });

beforeEach(async () => {
  setStoreForTests(new TripStore(new MemoryBackend()));
  await getStore().create(trip, "hash", owner.id);
  await getStore().rememberTrip(owner.id, trip.id, owner.name);
  jar.clear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  setStoreForTests(undefined);
  jar.clear();
});

describe("proposal permissions", () => {
  it("denies anonymous readers, editors, same-name Google members and ownerless trips", async () => {
    expect((await adminRequest()).status).toBe(401);
    await writeSession({ tripId: trip.id, name: owner.name });
    expect((await adminRequest()).status).toBe(403);
    await writeAccount({ ...owner, id: "b".repeat(64) });
    await writeSession({ tripId: trip.id, name: owner.name });
    expect((await adminRequest({ action: "invite", name: "Alex", key: key(), version: 0 })).status).toBe(403);
    await getStore().create({ ...trip, id: "legacy" }, "hash");
    await writeSession({ tripId: "legacy", name: owner.name });
    expect((await organizer.GET(req(), ctx("legacy"))).status).toBe(403);
  });

  it("keeps destination covers readable on older deployments and respects a later photo-free choice", async () => {
    const settings = { ...defaultProposalSettings(trip), route: ["Krabi, Thailand"], cover: "destination" };
    const live = await admin({ action: "publish", key: key(), version: 0, tripVersion: 1, settings });
    const raw = (await getStore().readProposal(trip.id))!;
    const record = JSON.parse(raw.payload);
    const legacy = { cover: z.enum(["route", "wing", "lake", "volcano", "sunset"]) };
    expect(ProposalSchema.extend(legacy).parse(record.proposal).cover).toBe("route");
    expect(ProposalSettingsSchema.extend(legacy).parse(record.settings).cover).toBe("route");
    const friend = await view(live.path!);
    expect(friend.proposal.cover).toBe("destination");
    expect(JSON.stringify(friend)).not.toMatch(/destinationCoverRevision|PRIVATE|TOPSECRET|https?:|\.jpg|\.webp/);
    await view(live.path!, respond());
    const current = await admin();
    expect(current.proposal?.cover).toBe("destination");
    expect(current.settings?.cover).toBe("destination");
    const updated = await admin({
      action: "publish", key: key(), version: current.version, tripVersion: 1, settings: { ...settings, cover: "route" },
    });
    expect(updated.replies[0].needsReview).toBe(false);
    expect((await view(live.path!)).proposal.cover).toBe("route");
    expect(JSON.parse((await getStore().readProposal(trip.id))!.payload)).not.toHaveProperty("destinationCoverRevision");
  });

  it("ignores a destination marker after a legacy editor publishes a new revision", async () => {
    const settings = { ...defaultProposalSettings(trip), route: ["Krabi, Thailand"], cover: "destination" };
    await admin({ action: "publish", key: key(), version: 0, tripVersion: 1, settings });
    const store = getStore();
    const raw = (await store.readProposal(trip.id))!;
    const row = JSON.parse(raw.payload);
    row.revision++;
    expect(await store.writeProposal(trip.id, {
      previous: raw.stamp, owner: owner.id, payload: JSON.stringify(row),
    })).toBeTruthy();
    expect((await admin()).proposal?.cover).toBe("route");
  });

  it("previews only approved fields, issues a separate capability, and checks it before every 304", async () => {
    const cmd = { action: "preview", key: key(), version: 0, tripVersion: 1, settings: { ...defaultProposalSettings(trip), questions: ["note", "pto"] } };
    const preview = await admin(cmd);
    expect(preview.path).toBeNull();
    expect(await getStore().readProposal(trip.id)).toBeNull();
    const live = await publish();
    expect(live.proposal).toEqual(preview.preview);
    expect(live.path).toMatch(/^\/r\/v1-[A-Za-z0-9_-]+#[a-f0-9]{64}$/);
    expect(live.path).not.toContain(trip.id);
    expect((await visit("/r/" + trip.id + "#" + tokenOf(live.path!))).status).toBe(404);
    await getStore().claimPreview(trip.id, "a".repeat(64));
    jar.clear();
    const first = await visit(live.path!);
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toContain("no-store");
    expect(first.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await first.text()).not.toMatch(/Zelda|PRIVATE|TOPSECRET|98765|roster|replies|contact|receipt|http/);
    const etag = { "If-None-Match": first.headers.get("etag")! };
    expect((await visit(live.path!, undefined, etag)).status).toBe(304);
    expect((await visit(live.path!, undefined, etag, "other-trip")).status).toBe(404);
    expect((await visit(live.path!.split("#")[0] + "#" + "a".repeat(64))).status).toBe(404);
    expect((await adminRequest()).status).toBe(401);
    await admin({ action: "revoke", key: key(), version: live.version });
    jar.clear();
    expect((await visit(live.path!, undefined, etag)).status).toBe(404);
    expect(await getStore().getPreview(trip.id)).toBe("a".repeat(64));
  });
});

function resumeGuest() { jar.delete("travel_account"); }

describe("private responses, lifecycle and consistency", () => {
  it("keeps identically named browsers separate and hides all other response activity from validators", async () => {
    const { path } = await publish();
    jar.clear();
    const first = await visit(path!);
    const validator = { "If-None-Match": first.headers.get("etag")! };
    const a = new Map(jar);
    jar.clear();
    await view(path!);
    const request = respond("B-private");
    expect((await view(path!, request)).mine?.answer.note).toBe("B-private");
    expect((await view(path!, request)).mine?.version).toBe(1);
    expect((await visit(path!, { ...request, answer: { ...request.answer, note: "changed" } })).status).toBe(409);
    jar.clear();
    a.forEach((v, k) => jar.set(k, v));
    expect((await visit(path!, undefined, validator)).status).toBe(304);
    expect((await view(path!)).mine).toBeNull();
    const result = await view(path!, respond("A-private"));
    expect(JSON.stringify(result)).not.toMatch(/B-private|roster|actor|receipts|updatedAt|confirmed/);
    expect(result.mine?.answer.note).toBe("A-private");
    const center = await admin();
    expect(center.replies).toHaveLength(2);
    expect(center.replies.map(r => r.answer.note).sort()).toEqual(["A-private", "B-private"]);
    expect(new Set(center.replies.map(r => r.id)).size).toBe(2);
    expect(center.replies.every(r => !r.confirmed)).toBe(true);
    expect(JSON.stringify(await getStore().get(trip.id))).not.toMatch(/A-private|B-private|Alex/);
    expect(await getStore().history(trip.id, 10)).toHaveLength(0);
    // A different account on this device does not inherit A's credential.
    expect((await view(path!)).mine).toBeNull();
  });

  it("claims a personal invite only on submit, rejects forwarding and reissues a blank invitation", async () => {
    const live = await publish();
    const invited = await admin({ action: "invite", name: "Roster-name", version: live.version, key: key() });
    const person = invited.roster[0];
    jar.clear();
    const empty = await view(person.path!);
    expect(JSON.stringify(empty)).not.toContain("Roster-name");
    expect(empty.inviteTaken).toBe(false);
    await view(person.path!, respond());
    jar.clear();
    const forwarded = await view(person.path!);
    expect(forwarded.mine).toBeNull();
    expect(forwarded.inviteTaken).toBe(true);
    expect((await visit(person.path!, respond("overwritten"))).status).toBe(409);
    const center = await admin();
    expect(center.replies[0].rosterId).toBe(person.id);
    const replacement = await admin({ action: "reissue", key: key(), version: center.version, rosterId: person.id });
    expect(replacement.replies[0].rosterId).toBeUndefined();
    expect(replacement.replies[0].answer.note).toBe("PRIVATE-REPLY");
    jar.clear();
    expect((await visit(person.path!)).status).toBe(404);
    expect((await view(replacement.roster[0].path!)).mine).toBeNull();
    const replaced = await view(replacement.roster[0].path!, respond("replacement"));
    expect(replaced.mine?.answer.note).toBe("replacement");
    expect(JSON.stringify(replaced)).not.toContain("PRIVATE-REPLY");
  });

  it("links a question to its frozen stop and protects prior answers during unpublished and stale revisions", async () => {
    const live = await publish();
    jar.clear();
    const v = await view(live.path!);
    const context = { kind: "item", id: v.proposal.stops[0].id };
    const action = respond();
    expect((await visit(live.path!, { ...action, answer: { ...action.answer, context: { kind: "cost", id: "missing" } } })).status).toBe(409);
    const sent = await view(live.path!, { ...action, answer: { ...action.answer, context } });
    expect(sent.mine?.contextLabel).toBe("Beach hike");
    const before = await admin();
    const resolved = await admin({ action: "resolve", key: key(), version: before.version, replyId: before.replies[0].id, resolved: true });
    expect(resolved.replies[0].resolved).toBe(true);
    const changed = await getStore().apply(trip.id, [{ op: "trip.update", set: { endDate: "2032-05-09" } }, { op: "item.remove", id: "beach" }], { author: owner.name, confirmed: true });
    expect(changed.ok).toBe(true);
    resumeGuest();
    expect((await view(live.path!)).proposal.endDate).toBe(trip.endDate);
    const cmd = { version: resolved.version, settings: resolved.settings, tripVersion: 2, key: key() };
    const preview = await admin({ ...cmd, action: "preview" });
    expect(preview.changes).toContain("Return moved 1 day later");
    const revised = await admin({ ...cmd, action: "publish" });
    expect(revised.replies[0]).toMatchObject({ needsReview: true, revision: 1, contextLabel: "Beach hike" });
    expect(revised.revision).toBe(2);
    expect(revised.path).toBe(live.path);
    resumeGuest();
    const stale = await visit(live.path!, { ...respond("stale"), version: 1 });
    expect(stale.status).toBe(409);
    expect((await stale.json()).view.mine.answer.note).toBe("PRIVATE-REPLY");
    const missing = await visit(live.path!, { ...action, key: key(), version: 1, revision: 2, answer: { ...action.answer, context } });
    expect(missing.status).toBe(409);
    const fresh = await view(live.path!, { ...respond("new"), version: 1, revision: 2 });
    expect(fresh.mine).toMatchObject({ version: 2, revision: 2, needsReview: false });
  });

  it("never automatically confirms, handles concurrent edits and flags a downgrade or withdrawal", async () => {
    const { path } = await publish();
    jar.clear();
    await view(path!);
    await view(path!, respond());
    let center = await admin();
    const replyId = center.replies[0].id;
    expect(center.replies[0].confirmed).toBe(false);
    const confirm = () => admin({ action: "confirm", confirmed: true, key: key(), version: center.version, replyId });
    center = await confirm();
    expect(center.replies[0].confirmed).toBe(true);
    resumeGuest();
    const edit = { ...respond(), version: 1, answer: { name: "Alex", status: "maybe" } };
    const responses = await Promise.all([visit(path!, edit), visit(path!, { ...edit, key: key() })]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    center = await admin();
    expect(center.replies[0]).toMatchObject({ confirmed: false, confirmationReview: true });
    resumeGuest();
    await view(path!, { ...respond(), version: 2 });
    center = await admin();
    center = await confirm();
    resumeGuest();
    expect((await view(path!, { action: "withdraw", revision: 1, version: 3, key: key() })).mine).toBeNull();
    center = await admin();
    expect(center.replies[0]).toMatchObject({ confirmed: false, confirmationReview: true, withdrawn: true });
    expect(JSON.stringify(center)).not.toContain("PRIVATE-REPLY");
    const deleted = await admin({ action: "delete", replyId, version: center.version, key: key() });
    expect(deleted.replies).toHaveLength(0);
  });

  it("permits read-only rollback, then close, reopen, rotate and expiry without changing trip history", async () => {
    const live = await publish();
    jar.clear();
    await view(live.path!);
    await view(live.path!, respond());
    vi.stubEnv("VOYROO_PROPOSAL_WRITES", "0");
    expect((await visit(live.path!, { ...respond(), version: 1 })).status).toBe(503);
    expect((await view(live.path!)).mine?.answer.note).toBe("PRIVATE-REPLY");
    const closed = await admin({ action: "close", version: live.version, key: key() });
    expect(closed.writesEnabled).toBe(false);
    expect(closed.status).toBe("closed");
    vi.stubEnv("VOYROO_PROPOSAL_WRITES", "1");
    resumeGuest();
    expect((await visit(live.path!, { ...respond(), version: 1 })).status).toBe(409);
    const opened = await admin({ action: "reopen", version: closed.version, key: key() });
    const rotated = await admin({ action: "rotate", version: opened.version, key: key() });
    expect(rotated.status).toBe("open");
    expect(rotated.path).not.toBe(live.path);
    resumeGuest();
    expect((await visit(live.path!)).status).toBe(404);
    expect((await view(rotated.path!)).mine?.answer.note).toBe("PRIVATE-REPLY");
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2030-01-01T00:00:00Z"));
    const expiring = await admin({ action: "publish", version: rotated.version, tripVersion: 1, key: key(), settings: {
      ...rotated.settings, deadline: { date: "2030-01-01", time: "10:00", tz: "Asia/Tokyo" },
    } });
    resumeGuest();
    expect((await view(expiring.path!)).status).toBe("open");
    clock.mockReturnValue(Date.parse("2030-01-01T01:00:00Z"));
    expect((await view(expiring.path!)).status).toBe("expired");
    expect((await visit(expiring.path!, { ...respond(), version: 1, revision: 2 })).status).toBe(409);
    clock.mockReturnValue(Date.parse("2030-04-02T00:00:00Z"));
    expect(await getStore().readProposal(trip.id)).toBeNull();
    expect((await getStore().get(trip.id))?.version).toBe(1);
  });
});

describe("proposal authorization at commit time", () => {
  it("cannot revive a revoked proposal when a guest write was already in flight", async () => {
    const live = await publish();
    jar.clear();
    await view(live.path!);
    const store = getStore();
    const commit = store.writeProposal.bind(store);
    vi.spyOn(store, "writeProposal").mockImplementationOnce(async (id, change) => {
      const revoked = await admin({ action: "revoke", key: key(), version: live.version });
      expect(revoked.status).toBe("revoked");
      resumeGuest();
      return commit(id, change);
    });
    expect((await visit(live.path!, respond())).status).toBe(404);
    const center = await admin();
    expect(center.replies).toHaveLength(0);
    expect(center.status).toBe("revoked");
    expect((await admin({ action: "publish", version: center.version, key: key(), tripVersion: 1, settings: live.settings })).path).not.toBe(live.path);
  });

  it("prevents form reuse after account switches, strictly validates answers and refuses cross-site writes", async () => {
    const live = await publish();
    jar.clear();
    const first = await view(live.path!);
    expect((await visit(live.path!, respond(), { origin: "https://other.example" })).status).toBe(403);
    expect((await visit(live.path!, respond(), { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await visit(live.path!, { ...respond(), actor: "INVALID" })).status).toBe(422);
    expect((await visit(live.path!, respond("a".repeat(25_000)))).status).toBe(413);
    expect((await visit(live.path!, { ...respond(), answer: { ...respond().answer, budget: "Undisclosed" } })).status).toBe(422);
    await writeAccount(owner);
    const other = await view(live.path!);
    expect(other.browser).not.toBe(first.browser);
    expect((await visit(live.path!, { ...respond(), browser: first.browser })).status).toBe(401);
    expect((await admin()).replies).toHaveLength(0);
  });

  it("prevents a trip edit between projection and publication, and retains the previous published revision", async () => {
    const live = await publish();
    const store = getStore();
    const write = store.writeProposal.bind(store);
    vi.spyOn(store, "writeProposal").mockImplementationOnce(async (id, change) => {
      expect((await store.apply(id, [{ op: "trip.update", set: { endDate: "2032-05-09" } }], { author: owner.name })).ok).toBe(true);
      return write(id, change);
    });
    expect((await adminRequest({ action: "publish", version: live.version, key: key(), tripVersion: 1,
      settings: { ...live.settings, title: "Stale draft" } })).status).toBe(409);
    expect((await admin()).proposal).toEqual(live.proposal);
  });

  it("keeps labels and spelling edits current while matching identity separately", async () => {
    const live = await publish();
    jar.clear();
    await view(live.path!);
    await view(live.path!, respond());
    const before = await admin();
    const edited = await admin({ action: "publish", settings: { ...before.settings,
      title: "New headline", stops: [{ id: "beach", title: "Beach hikes" }] }, version: before.version, key: key(), tripVersion: 1 });
    expect(edited.replies[0].needsReview).toBe(false);
    const invited = await admin({ action: "invite", name: "Alex", version: edited.version, key: key() });
    expect(invited.replies[0].rosterId).toBeUndefined();
    const matched = await admin({ action: "match", rosterId: invited.roster[0].id, replyId: invited.replies[0].id, version: invited.version, key: key() });
    expect(matched.replies[0].rosterId).toBe(invited.roster[0].id);
    expect(matched.replies[0].confirmed).toBe(false);
  });

  it("keeps error logs free of sensitive payloads and bearer secrets", async () => {
    const live = await publish();
    jar.clear();
    await view(live.path!);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(getStore(), "writeProposal").mockRejectedValueOnce(new Error("PRIVATE-REPLY " + live.path!));
    const result = await visit(live.path!, respond());
    expect(result.status).toBe(503);
    const surface = JSON.stringify([log.mock.calls, await result.text()]);
    expect(surface).not.toContain("PRIVATE-REPLY");
    expect(surface).not.toContain(tokenOf(live.path!));
  });
});

it("keeps a seven-person imported quote stable across six private replies, four confirmations and a material revision", async () => {
  const { sampleJourney } = await import("@/domain/planImport.fixture");
  const { reviewPlan } = await import("@/domain/planImport");
  const { ReviewedPlanSchema, reviewedValues } = await import("@/domain/planImportReview");
  const { reviewedTrip } = await import("@/domain/planner");
  const review = reviewPlan(sampleJourney, { startDate: "2027-01-01", items: [] });
  const imported = reviewedTrip(ReviewedPlanSchema.parse(reviewedValues(review)), { id: trip.id, name: owner.name, homeTz: "America/Los_Angeles" });
  setStoreForTests(new TripStore(new MemoryBackend()));
  await getStore().create(imported, "hash", owner.id);
  await getStore().rememberTrip(owner.id, imported.id, owner.name);
  const settings = { ...defaultProposalSettings(imported), showBudget: true };
  let live = await admin({ action: "publish", key: key(), version: 0, tripVersion: 1, settings });
  const snapshot = live.proposal!;
  expect(snapshot).toMatchObject({ plannedCount: 7, ptoDays: 5, budget: [{ basis: 7, currency: "USD" }] });
  expect(snapshot.budget![0].low).toBeGreaterThan(0);
  const names = ["Alex", "Bea", "Cam", "Dara", "Evan", "Fern", "Gio"];
  for (const name of names) live = await admin({ action: "invite", key: key(), version: live.version, name });
  const paths = names.map(name => live.roster.find(r => r.name === name)!.path!);
  expect(new Set(paths).size).toBe(7);
  const cookies: Map<string, string>[] = [];
  function restore(index: number) {
    jar.clear();
    cookies[index].forEach((value, cookie) => jar.set(cookie, value));
  }
  const answer = (i: number, status: string, version = 0, revision = 1) => ({
    action: "respond", revision, key: key(), version,
    answer: { name: names[i], status, note: "PRIVATE-GUEST-" + i },
  });
  const counts = (ownerView: OwnerView) => {
    const { roster, replies } = ownerView;
    const tally = (status: string) => replies.filter(r => r.answer.status === status).length;
    return {
      in: tally("in"), maybe: tally("maybe"), out: tally("out"),
      waiting: roster.filter(r => !replies.some(reply => reply.rosterId === r.id)).length,
      confirmed: replies.filter(r => r.confirmed).length, replies: replies.length,
    };
  };
  const statuses = ["in", "in", "in", "maybe", "maybe", "out"];
  for (const [i, status] of statuses.entries()) {
    jar.clear();
    const empty = await view(paths[i]);
    expect(empty.mine).toBeNull();
    expect(JSON.stringify(empty)).not.toMatch(/PRIVATE-GUEST|roster|replies/);
    const sent = await view(paths[i], answer(i, status));
    expect(sent.mine?.answer.note).toBe("PRIVATE-GUEST-" + i);
    expect(sent.proposal).toEqual(snapshot);
    cookies.push(new Map(jar));
  }
  live = await admin();
  expect(counts(live)).toEqual({ in: 3, maybe: 2, out: 1, waiting: 1, confirmed: 0, replies: 6 });
  restore(3);
  const prior = await view(paths[3]);
  expect(prior.mine?.answer.status).toBe("maybe");
  await view(paths[3], answer(3, "in", prior.mine!.version));
  live = await admin();
  expect(counts(live)).toEqual({ in: 4, maybe: 1, out: 1, waiting: 1, confirmed: 0, replies: 6 });
  for (const r of live.replies.filter(r => r.answer.status === "in")) {
    live = await admin({ action: "confirm", key: key(), version: live.version, replyId: r.id, confirmed: true });
  }
  expect(counts(live)).toEqual({ in: 4, maybe: 1, out: 1, waiting: 1, confirmed: 4, replies: 6 });
  expect(live.proposal).toEqual(snapshot);
  const change = await getStore().apply(imported.id, [{ op: "trip.update", set: { endDate: "2027-04-19" } }], { author: owner.name, confirmed: true });
  expect(change.ok).toBe(true);
  jar.clear();
  const outsider = await view(paths[6]);
  expect(outsider.proposal).toEqual(snapshot);
  expect(JSON.stringify(outsider)).not.toMatch(/PRIVATE-GUEST|roster|replies|confirmed/);
  const revised = await admin({ action: "publish", key: key(), version: live.version, tripVersion: 2, settings });
  expect(revised.path).toBe(live.path);
  expect(revised.proposal!.endDate).toBe("2027-04-19");
  expect(revised.replies.filter(r => r.needsReview)).toHaveLength(5);
  expect(revised.replies.find(r => r.answer.status === "out")?.needsReview).toBe(false);
  restore(3);
  const stale = await visit(paths[3], answer(3, "out", 2));
  expect(stale.status).toBe(409);
  const old = (await stale.json()).view as GuestView;
  expect(old.mine).toMatchObject({ needsReview: true, version: 2, answer: { status: "in", note: "PRIVATE-GUEST-3" } });
  expect(JSON.stringify(old)).not.toMatch(/PRIVATE-GUEST-[012456]/);
  const fresh = await view(paths[3], answer(3, "in", 2, revised.revision));
  expect(fresh.mine).toMatchObject({ version: 3, needsReview: false, revision: 2 });
  expect(fresh.proposal.budget).toEqual(snapshot.budget);
  const after = await admin();
  expect(after.replies).toHaveLength(6);
  expect(after.replies.filter(r => r.needsReview)).toHaveLength(4);
  expect(JSON.stringify(await getStore().get(imported.id))).not.toContain("PRIVATE-GUEST");
});

describe("stale delivery safeguards", () => {
  it("withdrawal cannot be reversed by an old initial form or a delayed retry", async () => {
    const live = await publish();
    jar.clear();
    const open = await view(live.path!);
    expect(open.editVersion).toBe(0);
    const create = respond("Original private note");
    await view(live.path!, create);
    const withdraw = { action: "withdraw", key: key(), revision: 1, version: 1 };
    const removed = await view(live.path!, withdraw);
    expect(removed.mine).toBeNull();
    expect(removed.editVersion).toBe(2);
    expect((await visit(live.path!, create)).status).toBe(409);
    expect((await visit(live.path!, respond("Old tab"))).status).toBe(409);
    expect((await view(live.path!, withdraw)).mine).toBeNull();
    const renewed = await view(live.path!, { ...respond("Fresh"), version: removed.editVersion });
    expect(renewed.mine?.answer.note).toBe("Fresh");
    expect((await visit(live.path!, withdraw)).status).toBe(409);
  });

  it("rejects card details and malformed choices without storing or echoing them", async () => {
    const cmd = { action: "publish", key: key(), tripVersion: 1, version: 0, settings: { ...defaultProposalSettings(trip), questions: ["shoot", "note"] } };
    const live = await admin(cmd);
    jar.clear();
    await view(live.path!);
    const forbidden = "4111 1111 1111 1111";
    const attempt = await visit(live.path!, respond(forbidden));
    expect(attempt.status).toBe(422);
    expect(await attempt.text()).not.toContain(forbidden);
    expect((await visit(live.path!, { ...respond(), answer: { ...respond().answer, shoot: "fabricated" } })).status).toBe(422);
    await writeAccount(owner);
    expect((await adminRequest({ ...cmd, key: key(), version: 1, settings: { ...cmd.settings, summary: forbidden } })).status).toBe(422);
    expect((await getStore().readProposal(trip.id))?.payload).not.toContain(forbidden);
  });

  it("excludes private decisions and credentials from member history, read-only guides and the live AI prompt", async () => {
    const { buildInstructions } = await import("./ai/prompt");
    const { publicTrip } = await import("./preview");
    const live = await publish();
    jar.clear();
    await view(live.path!);
    await view(live.path!, respond("Private-sentinel-guest"));
    const center = await admin();
    await admin({ action: "confirm", key: key(), version: center.version, replyId: center.replies[0].id, confirmed: true });
    const member = (await getStore().get(trip.id))!;
    const prompts = [null, "beach"].map(itemId => buildInstructions(member.trip, { me: owner.name, nowMs: Date.parse("2032-05-06T06:00Z"), day: "2032-05-06", itemId, live: { location: null } }));
    for (const result of [member, publicTrip(member.trip), await getStore().history(trip.id, 200), ...prompts]) {
      const encoded = JSON.stringify(result);
      for (const sentinel of ["Private-sentinel-guest", "Alex", center.replies[0].id, tokenOf(live.path!)]) expect(encoded.includes(sentinel)).toBe(false);
    }
  });
});

describe("separate optional activity preferences", () => {
  it("only accepts published optional IDs for active questions and erases choices on withdrawal", async () => {
    const settings = { ...defaultProposalSettings(trip), summary: "Spend a weekend together", questions: ["shoot"], optionalIds: ["beach"] };
    const { path } = await admin({ action: "publish", version: 0, tripVersion: 1, key: key(), settings });
    jar.clear();
    const { proposal } = await view(path!);
    const id = proposal.stops[0].id;
    const answer = { name: "Alex", status: "in", activities: { [id]: "Yes" } };
    for (const invalid of [
      { ...answer, activities: { beach: "No" } },
      { ...answer, activities: { [id]: "Sometimes" } },
      { ...answer, activities: { [id]: "Maybe", rabc_def: "Yes" } },
      { ...answer, shoot: "No" },
      { ...answer, status: "out" },
    ]) expect((await visit(path!, { ...respond(), answer: invalid })).status).toBe(422);
    const sent = await view(path!, { ...respond(), answer });
    expect(sent.mine?.answer).toEqual(answer);
    const owner = await admin();
    expect(owner.replies[0].answer.activities).toEqual({ [id]: "Yes" });
    resumeGuest();
    const switched = await view(path!, { ...respond(), version: 1, answer: { ...answer, activities: { [id]: "No" } } });
    expect(switched.mine?.answer.activities).toEqual({ [id]: "No" });
    const removed = await admin({ action: "publish", version: owner.version + 1, tripVersion: 1, key: key(), settings: { ...settings, stops: [], optionalIds: [] } });
    expect(removed.retiredActivities).toEqual({ [id]: "Beach hike" });
    resumeGuest();
    expect(JSON.stringify(await view(path!))).not.toContain("Beach hike");
    await view(path!, { action: "withdraw", version: 2, revision: 2, key: key() });
    expect(JSON.stringify(await admin())).not.toMatch(/"activities"|Beach hike/);
  });

  it("refuses per-activity answers for a required stop or disabled question", async () => {
    const settings = { ...defaultProposalSettings(trip), questions: ["shoot"] };
    const first = await admin({ action: "publish", version: 0, tripVersion: 1, key: key(), settings });
    const id = first.proposal!.stops[0].id;
    const answer = { name: "Alex", status: "maybe", activities: { [id]: "Maybe" } };
    jar.clear();
    await view(first.path!);
    expect((await visit(first.path!, { ...respond(), answer })).status).toBe(422);
    await admin({ action: "publish", version: 1, tripVersion: 1, key: key(), settings: { ...settings, questions: [], optionalIds: ["beach"] } });
    resumeGuest();
    expect((await visit(first.path!, { ...respond(), revision: 2, answer })).status).toBe(422);
  });
});
