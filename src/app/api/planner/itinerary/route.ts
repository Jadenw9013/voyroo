import { NextResponse } from "next/server";
import { cleanPlannerJSON } from "@/domain/plannerInput";
import { ItineraryDraftSchema, readItineraryDraft } from "@/domain/planImportDraft";
import { readAccount } from "@/server/auth";
import { getStore, jsonError, rateLimit, readJson, sameSite } from "@/server/http";

const noStore = { "Cache-Control": "private, no-store" };

// A separate key keeps a half-edited paste from erasing a conversation.
export async function GET() {
  const account = await readAccount();
  if (!account) return jsonError(401, "Sign in to resume a synced itinerary.");
  const draft = readItineraryDraft(await getStore().getPlanner(account.id + ":itinerary"));
  return NextResponse.json({ draft }, { headers: noStore });
}

export async function POST(request: Request) {
  const denied = sameSite(request);
  if (denied) return denied;
  const account = await readAccount();
  if (!account) return jsonError(401, "Your session ended. Sign in to sync this draft.");
  if (process.env.VOYROO_PLANNING_WRITES === "0") return jsonError(503, "Draft sync is paused.");
  const limited = await rateLimit(request, "itineraryDraft", 120, 3600);
  if (limited) return limited;
  const body = await readJson(request, 640 * 1024);
  if (!body.ok) return body.res;
  const parsed = ItineraryDraftSchema.safeParse(JSON.parse(cleanPlannerJSON(body.body.draft ?? null)));
  if (!parsed.success) return jsonError(400, "Check the draft size and fields before syncing.");
  const key = account.id + ":itinerary";
  const store = getStore();
  const current = readItineraryDraft(await store.getPlanner(key));
  if (current && (current.id !== parsed.data.id || current.updated > parsed.data.updated)) return jsonError(409, "A different draft was synced. Your edits are still on this device.");
  await store.setPlanner(key, JSON.stringify(parsed.data));
  return NextResponse.json({ saved: true }, { headers: noStore });
}

export async function DELETE(request: Request) {
  const denied = sameSite(request);
  if (denied) return denied;
  const account = await readAccount();
  if (!account) return jsonError(401, "Sign in to clear a synced draft.");
  const key = account.id + ":itinerary";
  const store = getStore();
  const current = readItineraryDraft(await store.getPlanner(key));
  if (current && current.id === new URL(request.url).searchParams.get("id")) await store.setPlanner(key, "");
  return NextResponse.json({ ok: true }, { headers: noStore });
}
