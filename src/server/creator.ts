import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { Trip } from "@/domain/types";
import { seal, storePasscode, unseal } from "./auth";
import { getStore } from "./db";
import { CREATOR_SECONDS } from "./store";

const digest = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** Only a successful new trip creation can mint this proof. Existing guest
 * sessions and the (shared, changeable) editing passcode are insufficient. */
export async function createOwnedTrip(trip: Trip, passcode: string, accountId?: string) {
  const proof = accountId ? null : randomBytes(32).toString("hex");
  const hash = await storePasscode(passcode, trip.id, accountId);
  if (!await getStore().create(trip, hash, accountId, proof ? digest(proof) : undefined)) return false;
  if (proof) {
    (await cookies()).set(`creator_${trip.id}`, seal(`creator:${trip.id}`, proof, CREATOR_SECONDS), {
      path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production", maxAge: CREATOR_SECONDS,
    });
  }
  return true;
}

/** Called only after the Google callback verifies the account and a matching
 * guest membership. Atomic consumption prevents a second account claiming it. */
export async function verifyGuestCreator(tripId: string, accountId: string) {
  const jar = await cookies();
  const name = `creator_${tripId}`;
  const value = jar.get(name)?.value;
  if (!value) return;
  const proof = unseal<string>(`creator:${tripId}`, value);
  if (proof) await getStore().claimCreator(tripId, digest(proof), accountId);
  jar.set(name, "", { path: "/", maxAge: 0 });
}
