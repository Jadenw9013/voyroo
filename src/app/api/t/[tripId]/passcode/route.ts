import { passcodeAccess, recoverPasscode } from "@/server/auth";
import { getStore, jsonError, requireSession } from "@/server/http";

/** Reveal the current invitation code only to the recorded owner on request. */
export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  const auth = await requireSession(request, tripId);
  if (!auth.ok) return auth.res;
  const { accountId } = auth.session;
  if (!accountId || (await passcodeAccess(auth.session)) !== "owner") {
    return jsonError(403, "Only the trip owner can copy the saved passcode.");
  }
  const record = await getStore().getPass(tripId);
  const passcode = record ? recoverPasscode(record, tripId, accountId) : null;
  return Response.json({ passcode }, { headers: { "Cache-Control": "private, no-store" } });
}
