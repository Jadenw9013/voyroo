import "server-only";
import { NextResponse } from "next/server";
import { sameSite, TRIP_ID } from "./http";

export const fail = (status: number, error: string, view?: unknown) => NextResponse.json({ error, ...(view ? { view } : {}) }, { status });
export const unavailable = () => fail(404, "This proposal link is no longer available.");
export const paused = () => fail(503, "Saving is paused. Keep this window open and try again later.");

export type ProposalContext = { params: Promise<{ tripId: string }> };
/** All paths, including denials, redirects and validation failures, are private.
 * Never include tokens, answers, Redis errors or Zod inputs in logs/errors. */
export function proposalRoute(
  run: (request: Request, id: string, address: string) => Promise<NextResponse>,
  resolve: (address: string) => string | null = id => id,
) {
  return async function handle(request: Request, { params }: ProposalContext) {
    let response: NextResponse;
    try {
      const { tripId: address } = await params;
      const tripId = resolve(address);
      const blocked = request.headers.get("sec-fetch-site") === "cross-site" || sameSite(request);
      response = blocked ? fail(403, "Open this link in Voyroo.") : !tripId || !TRIP_ID.test(tripId) ? unavailable() : await run(request, tripId, address);
    } catch {
      console.error("Proposal request interrupted.");
      response = fail(503, "The proposal could not be loaded. Please try again.");
    }
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    response.headers.set("Vary", "Cookie, X-Proposal-Token");
    return response;
  };
}
