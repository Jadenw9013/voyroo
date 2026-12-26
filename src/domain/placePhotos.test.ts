import { readFileSync, readdirSync } from "node:fs";
import sharp from "sharp";
import { expect, it } from "vitest";
import { itemPhotoUrl, tripCoverUrl } from "./links";
import { photoSearchLabel, placePhoto } from "./placePhotos";

const destination = (dest: string) => placePhoto({ kind: "destination", dest });
const activity = (title: string) => placePhoto({ kind: "activity", title, dest: "Krabi, Thailand" });

it("selects a distinct, credited local scene for each supported place and ships decodable landscape photographs", async () => {
  const credits = readFileSync("public/places/credits.html", "utf8");
  const entries = [
    destination("Krabi, Thailand"), destination("Guatemala"), destination("Antigua, Guatemala"),
    ...["Ao Nang Beach at sunset", "Railay Beach", "Koh Hong lagoon", "Kayaking at Ao Thalane", "Phuket Old Town",
      "Thalang Road", "Maya Bay", "Ko Phi Phi", "Phra Nang Cave Beach", "Ko Poda", "Black Crab Night Market",
      "Krabi Walking Street", "Wat Tham Suea"].map(activity),
    placePhoto({ title: "Lake Atitlán tour" }), placePhoto({ title: "Acatenango overnight hike" }),
  ];
  const files = readdirSync("public/places").filter((name) => name.endsWith(".jpg"));
  expect(entries.map((p) => p?.src).sort()).toEqual(files.map((name) => "/places/" + name).sort());
  for (const entry of entries) {
    const { src, label, source, credit } = entry!;
    expect(credits).toContain(src.split("/").at(-1));
    expect(credits).toContain(label);
    expect(credits).toContain(source);
    expect(credits).toContain(credit.split(" · ")[0]);
    expect(source).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    const image = sharp("public" + src);
    const { width, height } = await image.metadata();
    expect(width).toBeGreaterThanOrEqual(1080);
    expect(height).toBeGreaterThanOrEqual(540);
    await image.resize(1, 1).raw().toBuffer();
  }
});

it("resolves alternate naming and keeps each excursion separate from its base city", () => {
  expect(activity("Ao Tha Lane kayak")?.label).toBe("Ao Thalane");
  expect(activity("Visit Hong Islands")?.label).toBe("Hong Island Lagoon");
  expect(activity("Old Phuket Town and Soi Rommanee")?.label).toMatch(/Soi Rommanee/);
  expect(activity("Sunset at Ao Nang")?.label).toBe("Ao Nang Beach");
  expect(activity("Phi Phi Leh")?.label).toMatch(/^Maya Bay/);
  expect(placePhoto({ place: "Koh Phi Phi", title: "Boat to Maya Bay" })?.label).toMatch(/^Maya Bay/);
  expect(destination("Krabi & Phuket, Thailand")?.label).toBe("Krabi, Thailand");
  expect(destination("Phuket & Krabi, Thailand")?.label).toMatch(/Phuket Old Town/);
  expect(destination("Lago de Atitlan")?.label).toBe("Lake Atitlán");
});

it("never labels a hotel, a generic activity, another town or a namesake as a landmark", () => {
  for (const name of ["Guatemala City, Guatemala", "Flores, Guatemala", "Antigua and Barbuda", "Thailand", "Krabi Heritage Hotel"]) {
    expect(destination(name)).toBeUndefined();
  }
  for (const title of ["Railay Beach Resort", "Krabi Heritage Hotel", "Ao Nang Night Market", "Free time", "Hong Kong", "Maya Bay Cafe"]) {
    expect(activity(title)).toBeUndefined();
  }
  expect(placePhoto({ title: "Tiger Cave Temple", near: "Kanchanaburi", dest: "Krabi" })).toBeUndefined();
  expect(placePhoto({ title: "Railay Beach", kind: "stay" })).toBeUndefined();
  expect(placePhoto({ title: "Lunch", place: "Koh Hong", kind: "food" })).toBeUndefined();
});

it("keeps itinerary prose, street addresses and private identifiers out of new photo URLs", () => {
  const trip = { id: "trip", destination: "Krabi, Thailand", name: "A surprise for Taylor" };
  const url = itemPhotoUrl({
    id: "item", kind: "activity", title: "Go kayaking with Taylor, ref QWERTY",
    place: { address: "99 Private Street, Chalong, Phuket" },
  }, trip);
  expect(decodeURIComponent(url)).toContain("near=Phuket");
  expect(decodeURIComponent(url)).not.toMatch(/kayaking|Taylor|QWERTY|99|Street/);
  for (const address of ["The Lantern, Harbour Road, Phuket", "A street, Taylor’s residence, Phuket", "Someone’s house, Unlisted lane, Other Name"]) {
    const link = itemPhotoUrl({ id: "a", kind: "activity", title: "Walk", place: { name: "Public gardens", address } }, trip);
    const params = new URL(link, "https://example.test").searchParams;
    expect(params.get("near")).toBe(address.endsWith("Phuket") ? "Phuket" : null);
    expect(decodeURIComponent(link)).not.toMatch(/lantern|harbour|residence|unlisted|house|other name/i);
  }
  expect(decodeURIComponent(tripCoverUrl(trip))).not.toMatch(/surprise|Taylor/);
  expect(tripCoverUrl({ ...trip, cover: "https://tse3.mm.bing.net/th?id=old" })).toContain("/api/photo?");
  expect(tripCoverUrl({ ...trip, cover: "https://images.example/own.jpg" })).toBe("https://images.example/own.jpg");
  for (const label of ["12 Main Road", "Riverside Hotel confirmation ABCDEF", "a@example.org", "08.1234, 97.1234", "Hospital", "https://private.example"]) {
    expect(photoSearchLabel(label)).toBe("");
  }
  expect(photoSearchLabel("東京タワー")).toBe("東京タワー");
});
