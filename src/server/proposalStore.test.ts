import { execFile, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { defaultProposalSettings, projectProposal } from "@/domain/pitch";
import type { Trip } from "@/domain/types";
import { setStoreForTests } from "./db";
import { commit, loadProposal, replay, writesEnabled, type ProposalRecord } from "./proposalRecord";
import { MemoryBackend, RedisBackend, TripStore, type Backend, type RedisLike } from "./store";

async function exerciseProposalCas(db: Backend) {
  const id = "atomic-proposal", owner = "a".repeat(64);
  await db.init("guest", "{}", { passHash: "test", creatorDigest: "creator-test" });
  expect(await db.claimCreator("guest", "wrong", owner)).toBe(false);
  expect(await db.claimCreator("guest", "creator-test", owner)).toBe(true);
  expect(await db.claimCreator("guest", "creator-test", "b".repeat(64))).toBe(false);
  expect(await db.owner("guest")).toBe(owner);
  await db.init(id, "{}", { passHash: "test", owner });
  const first = { previous: null, payload: "first", owner, tripVersion: 1 };
  expect(await db.readProposal(id)).toBeNull();
  expect(await db.writeProposal(id, { ...first, owner: "b".repeat(64) })).toBe(false);
  expect(await db.writeProposal(id, { ...first, tripVersion: 2 })).toBe(false);
  expect(await db.writeProposal(id, first)).toBe(true);
  expect(await db.writeProposal(id, first)).toBe(false);
  const previous = (await db.readProposal(id))!.stamp;
  const update = { previous, payload: "second", owner };
  expect(await db.writeProposal(id, { ...update, deadline: Date.now() - 1000 })).toBe(false);
  expect((await db.readProposal(id))!.payload).toBe("first");
  expect((await Promise.all([db.writeProposal(id, update), db.writeProposal(id, update)])).sort()).toEqual([false, true]);
  const second = (await db.readProposal(id))!;
  expect(second.stamp).not.toBe(previous);
  expect(second.payload).toBe("second");
  expect(await db.writeProposal(id, { ...update, previous: second.stamp, purgeAt: Date.now() - 1000 })).toBe(true);
  expect(await db.readProposal(id)).toBeNull();
  // A new publication cannot be overwritten by a delayed request from a retired one.
  expect(await db.writeProposal(id, first)).toBe(true);
  expect(await db.writeProposal(id, update)).toBe(false);
  expect(await db.read(id)).toEqual({ state: "{}", version: 1 });
  expect(await db.log(id, 5)).toEqual([]);
}

describe("private proposal persistence", () => {
  it("atomically checks the owner, trip version, proposal stamp and deadline in memory", async () => {
    await exerciseProposalCas(new MemoryBackend());
  });
});

// This opt-in test launches its own empty, private Unix-socket instance. Never
// read a Redis URL, production secrets, or reuse an existing database.
const bin = process.env.VOYROO_REDIS_TEST_BIN;
it.skipIf(!bin)("runs the same CAS and guest-creator races on isolated Redis", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vr-"));
  const socket = join(dir, "db.sock");
  const start = () => spawn(join(bin!, "redis-server"), [
    "--port", "0", "--dir", dir, "--save", "", "--appendonly", "no", "--unixsocket", socket, "--unixsocketperm", "700",
  ], { stdio: "ignore" });
  let redis = start();
  const stop = async () => {
    redis.kill("SIGTERM");
    await vi.waitFor(() => expect(redis.exitCode ?? redis.signalCode).not.toBeNull(), { timeout: 2000 });
  };
  const command = async (...args: string[]) => {
    const { stdout } = await promisify(execFile)(join(bin!, "redis-cli"), ["-s", socket, "--json", ...args]);
    return JSON.parse(stdout.trim());
  };
  try {
    await vi.waitFor(async () => expect(await command("PING")).toBe("PONG"), { timeout: 3000 });
    const client = {
      eval: (script: string, keys: string[], args: string[]) => command("EVAL", script, String(keys.length), ...keys, ...args),
      get: (key: string) => command("GET", key),
      mget: (...keys: string[]) => command("MGET", ...keys),
      lrange: (key: string, start: number, stop: number) => command("LRANGE", key, String(start), String(stop)),
    } as RedisLike;
    const db = new RedisBackend(client);
    await exerciseProposalCas(db);
    // A realistic record, an app restart, a private Redis snapshot, a full
    // server restart, then a retry with writes paused and re-enabled.
    const owner = "a".repeat(64);
    const trip: Trip = {
      id: "restart", schema: 2, name: "A weekend", destination: "Krabi, Thailand", startDate: "2032-09-05", endDate: "2032-09-06",
      currency: "EUR", people: ["Sam"], todos: [], tz: "UTC",
      items: ["Boat tour", "Cliff walk"].map((title, i) => ({ id: "option-" + i, title, kind: "activity", maybe: true })),
      estimates: [{ id: "price", title: "Boat tour", currency: "EUR", itemId: "option-0", low: 45, basis: "person" }],
    };
    const settings = { ...defaultProposalSettings(trip), showBudget: true };
    const proposal = projectProposal(trip, settings);
    const [boat, walk] = proposal.stops;
    const saved: ProposalRecord = {
      schema: 1, owner, version: 0, lastOwnerVersion: 0, revision: 1, address: "opaque-test-address",
      proposal, settings, group: "test-only", roster: [], receipts: [],
      replies: [{ actor: "hash", id: "synthetic", version: 1, revision: 1, updatedAt: 1234, withdrawn: false,
        needsReview: false, confirmed: false, confirmationReview: false, resolved: false,
        answer: { name: "Guest", status: "maybe", note: "Is there time for a swim?", activities: { [boat.id]: "Yes", [walk.id]: "No" } } }],
    };
    const receipt = { request: "synthetic-request-hash", payload: "synthetic-payload-hash" };
    await db.init(trip.id, JSON.stringify(trip), { passHash: "test", owner });
    setStoreForTests(new TripStore(db));
    expect(await commit(trip.id, null, saved, receipt, { tripVersion: 1 })).toBe(true);
    const first = await loadProposal(trip.id);
    expect(first?.row).toEqual(JSON.parse(JSON.stringify(saved)));
    expect(await command("SAVE")).toBe("OK");
    await stop();
    redis = start();
    await vi.waitFor(async () => expect(await command("PING")).toBe("PONG"), { timeout: 3000 });
    const reconnected = new TripStore(new RedisBackend({ ...client }));
    setStoreForTests(reconnected);
    vi.stubEnv("VOYROO_PROPOSAL_WRITES", "0");
    expect(writesEnabled()).toBe(false);
    const restored = await loadProposal(trip.id);
    expect(restored).toEqual(first);
    expect(restored?.row.proposal.cover).toBe("destination");
    expect(restored?.row.replies[0].answer.activities).toEqual({ [boat.id]: "Yes", [walk.id]: "No" });
    expect(restored?.row.proposal.budget?.[0].lines[0]).toMatchObject({ itemId: boat.id, low: 4500, groupRate: false });
    expect(replay(restored!.row, receipt)).toBe(true);
    expect(JSON.stringify(await reconnected.get(trip.id))).not.toContain("time for a swim");
    expect(await reconnected.history(trip.id, 5)).toEqual([]);
    vi.stubEnv("VOYROO_PROPOSAL_WRITES", "1");
    expect(writesEnabled()).toBe(true);
    restored!.row.closedAt = Date.now();
    expect(await commit(trip.id, restored!.stamp, restored!.row, { request: "close", payload: "close-hash" })).toBe(true);
    expect(await command("PTTL", "t:restart:proposal")).toBeGreaterThan(89 * 86400000);
    expect((await loadProposal(trip.id))!.row.replies).toEqual(first!.row.replies);
    await command("DEL", "t:atomic-proposal:state");
    expect(await db.readProposal("atomic-proposal")).toBeNull();
    expect(await command("EXISTS", "t:atomic-proposal:proposal")).toBe(0);
  } finally {
    setStoreForTests(undefined);
    vi.unstubAllEnvs();
    await stop();
    await rm(dir, { recursive: true, force: true });
  }
}, 12000);
