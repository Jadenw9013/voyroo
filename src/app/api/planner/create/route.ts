import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createOwnedTrip } from "@/server/creator";
import { z } from "zod";
import { ImportedCreateSchema } from "@/domain/planImportReview";
import { tripProblems } from "@/domain/change";
import { cleanPlannerJSON } from "@/domain/plannerInput";
import { plannerRecovery } from "@/domain/plannerRecovery";
import { PlannerSnapshotSchema, plannerProblems, plannerTrip, reviewedTrip } from "@/domain/planner";
import { isZone } from "@/domain/time";
import { newTripId, readAccount, readSession, writeSession } from "@/server/auth";
import { firstName, getStore, jsonError, rateLimit, readJson, sameSite } from "@/server/http";
import { resolveContextualPhotoUrl } from "@/server/photos";

const schema = z.union([ImportedCreateSchema, z.object({ snapshot: PlannerSnapshotSchema, homeTz: z.string().refine(isZone), homeCurrency: z.string().regex(/^[A-Z]{3}$/) }).strict()]);

export async function POST(request: Request) {
  const denied = sameSite(request);
  if (denied) return denied;
  const limited = await rateLimit(request, "trips", 20, 3600, "That's a lot of new trips this hour. Try again later.");
  if (limited) return limited;
  const body = await readJson(request, 320 * 1024);
  if (!body.ok) return body.res;
  const parsed = schema.safeParse(JSON.parse(cleanPlannerJSON(body.body)));
  if (!parsed.success) return jsonError(400, "This draft needs a correction before it can be saved.");
  const imported = "reviewed" in parsed.data ? parsed.data : null;
  const classic = "snapshot" in parsed.data ? parsed.data : null;
  if (imported && process.env.VOYROO_PLANNING_WRITES === "0") return jsonError(503, "Itinerary creation is paused. Your draft is still here. Try again later.");
  const { homeTz } = parsed.data;
  const account = await readAccount();
  const name = firstName(account?.name.split(/\s+/)[0]) || imported?.travelerName || classic?.snapshot.draft?.travelerName || "";
  if (classic && plannerRecovery(classic.snapshot.messages, classic.snapshot.draft)) return jsonError(400, "Details are missing. Open Paste an itinerary to review the original plan before saving.");
  const problems = classic ? plannerProblems(classic.snapshot.draft, name) : [];
  if (problems.length) return jsonError(400, problems.join(" "));
  const suffix = createHash("sha256").update(`${account?.id || "guest"}:${imported?.id || classic!.snapshot.id}`).digest("hex").slice(0, 16);
  const id = imported ? `journey-${suffix}` : newTripId(classic!.snapshot.draft!.name || classic!.snapshot.draft!.destination!).replace(/-[^-]+$/, `-${suffix}`);
  const trip = imported ? reviewedTrip(imported.reviewed, { id, name, homeTz }) : plannerTrip(classic!.snapshot.draft!, { id, name, homeTz, homeCurrency: classic!.homeCurrency });
  trip.people = name ? [name] : [];
  if (!imported && !trip.cover) {
    const resolvedCover = await resolveContextualPhotoUrl({
      title: trip.name,
      dest: trip.destination,
      kind: "destination",
    });
    if (resolvedCover && /^https:\/\//.test(resolvedCover)) {
      trip.cover = resolvedCover;
    }
  }
  const issues = tripProblems(trip);
  if (issues.length) return jsonError(400, issues.join(" "));
  const existing = await getStore().get(id);
  if (existing) return await readSession(id) ? NextResponse.json({ ok: true, id, passcode: null }) : jsonError(409, "This trip has already been saved. Open it from Your trips.");
  const passcode = randomBytes(9).toString("base64url");
  if (!await createOwnedTrip(trip, passcode, account?.id)) return jsonError(409, "This trip is already being saved. Try again.");
  await writeSession({ tripId: id, name });
  if (account && !imported) await getStore().setPlanner(account.id, "");
  return NextResponse.json({ ok: true, id, passcode }, { headers: { "Cache-Control": "no-store" } });
}
