import { NextResponse } from "next/server";
import { placePhoto } from "@/domain/placePhotos";
import { hasTripAccess } from "@/server/auth";
import { getStore, requester } from "@/server/http";
import { getContextualPhoto, strictPhotoParams } from "@/server/photos";
import { previewAllowed } from "@/server/preview";

/** Older clients expect a stock JPEG. New clients render their own fallback on 204. */
function legacyStock(kind: string, dest: string): string {
  if (kind === "stay") return "/hotel-room-night.jpg";
  if (kind === "flight" || kind === "transport") return "/flight-sunset-wing.jpg";
  if (!/guatemala|atitl[aá]n|antigua|panajachel|pacaya|flores|tikal/i.test(dest)) return "/photo-placeholder.jpg";
  if (kind === "food") return "/antigua-hotel.jpg";
  return kind === "destination" ? "/guatemala-hero-sunset.jpg" : "/lake-atitlan-hero.jpg";
}

export const maxDuration = 60;
const LOOKUPS_PER_HOUR = 200;

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const title = (sp.get("title") || "").slice(0, 200);
  const place = (sp.get("place") || "").slice(0, 200);
  const dest = (sp.get("dest") || "").slice(0, 200);
  const near = (sp.get("near") || "").slice(0, 200);
  const kind = (sp.get("kind") || "activity").slice(0, 40);
  const idx = Math.max(0, Math.min(10, Number(sp.get("idx") || "0") || 0));
  const strict = sp.get("v") === "5";
  const headers = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Voyroo-Photo": kind === "destination" ? "destination" : "place",
  };
  const missing = () => {
    const unavailable = { ...headers, "X-Voyroo-Photo": "none" };
    return strict
      ? new Response(null, { status: 204, headers: unavailable })
      : NextResponse.redirect(new URL(legacyStock(kind, dest), request.url), { status: 307, headers: unavailable });
  };

  // A revoked or incomplete guide URL cannot borrow a different signed-in trip's access.
  const allowed = sp.has("trip") || sp.has("token")
    ? await previewAllowed(sp.get("trip") ?? "", sp.get("token") ?? "")
    : await hasTripAccess();
  if (!allowed) return missing();

  const input = { title, place, dest, near, kind, idx };
  if (strict) {
    const local = placePhoto(input);
    if (local) return NextResponse.redirect(new URL(local.src, request.url), { status: 307, headers });
  }
  const params = strict ? strictPhotoParams(input) : input;
  if (!params) return missing();

  const photo = await getContextualPhoto(params, {
    mayLookUp: async () => {
      const who = await requester(request);
      return (await getStore().hit(`photo:${who}`, 3600)) <= LOOKUPS_PER_HOUR;
    },
  });
  if (!photo) return missing();
  return new Response(photo.bytes as BodyInit, {
    headers: { ...headers, "Content-Type": photo.type, "Cache-Control": "private, no-store" },
  });
}
