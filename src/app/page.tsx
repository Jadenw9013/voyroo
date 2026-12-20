import { connection } from "next/server";
import { Home } from "@/features/home/Home";
import { joinedTrips, readAccount } from "@/server/auth";
import { firstName } from "@/server/http";
import { getStore } from "@/server/db";
import { SEED_TRIP_ID } from "@/server/seed";
import { PlannerSnapshotSchema } from "@/domain/planner";
import { addDays, todayIn } from "@/domain/time";

async function loadLibrary() {
  const store = getStore();
  const ids = await joinedTrips();
  const [trips, seed] = await Promise.all([ids.length ? store.list(ids) : [], store.get(SEED_TRIP_ID)]);
  // Legacy index entries have no zone. Only read the full trip if it
  // could be in progress and needs the same local calendar day as Today.
  const serverNow = Date.now();
  const today = todayIn("UTC", serverNow);
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);
  const library = await Promise.all(trips.map(async (trip) => {
    if (trip.tz || trip.startDate > tomorrow || trip.endDate < yesterday) return trip;
    const state = trip.id === SEED_TRIP_ID ? seed : await store.get(trip.id);
    return state ? { ...trip, tz: state.trip.tz } : trip;
  }));
  // Keep the invitation for visitors who haven't joined the original trip.
  const claimed = !!process.env.TRIP_PASSCODE || (await store.getPass(SEED_TRIP_ID)) !== null;
  const original = seed && !ids.includes(SEED_TRIP_ID) ? { id: SEED_TRIP_ID, name: seed.trip.name, claimed } : null;
  return { trips: library, serverNow, original };
}

/** A personal planning workspace, including the account's active conversation. */
export default async function Page({ searchParams }: { searchParams: Promise<{ all?: string; new?: string }> }) {
  await connection();
  const [{ new: create }, library, account] = await Promise.all([searchParams, loadLibrary(), readAccount()]);
  const raw = account ? await getStore().getPlanner(account.id) : null;
  let snapshot = null;
  try { snapshot = raw ? PlannerSnapshotSchema.parse(JSON.parse(raw)) : null; } catch { /* A new draft is available. */ }
  return <Home {...library} create={!!create} account={account} initialSnapshot={snapshot} initialName={firstName(account?.name.split(/\s+/)[0]) ?? ""} />;
}
