import type { Proposal } from "./pitch";
import { placePhoto, type PlacePhoto } from "./placePhotos";

export const covers = {
  destination: { title: "Destination photo", src: "" },
  route: { title: "Route & dates", src: "" },
  wing: { title: "From the air", src: "/flight-sunset-wing.jpg" },
  lake: { title: "Lake Atitlán", src: "/lake-atitlan-hero.jpg" },
  volcano: { title: "Guatemala at night", src: "/volcano-sidebar-night.jpg" },
  sunset: { title: "Guatemala at sunset", src: "/guatemala-hero-sunset.jpg" },
};

/** Match only public route labels. No geocoding or arbitrary image URLs. */
export function destinationPhoto(route: readonly string[]): PlacePhoto | undefined {
  for (const dest of route) {
    const photo = placePhoto({ dest, kind: "destination" });
    if (photo) return photo;
  }
}

type Cover = Pick<Proposal, "cover" | "route">;

/** Keep older manual choices available on the trips they actually depict. */
export function proposalCover({ cover, route }: Cover): PlacePhoto | undefined {
  if (cover === "destination") return destinationPhoto(route);
  if (cover === "route") return;
  const atitlan = route.some((name) => /\b(?:atitl[aá]n|panajachel|san marcos la laguna)\b/iu.test(name));
  if (cover === "lake" && !atitlan) return;
  if ((cover === "volcano" || cover === "sunset") && !atitlan && !route.some((name) => /\bguatemala\b/i.test(name))) return;
  const choice = covers[cover];
  if (choice?.src) return { src: choice.src, label: choice.title, credit: "", source: "" };
}

export function proposalPhoto(p: Proposal, stop: Proposal["stops"][number]): PlacePhoto | undefined {
  // A stop may be a display copy. Always resolve it against the reviewed snapshot.
  const item = p.stops.find((s) => s.id === stop.id);
  if (!item || !["activity", "food", "other"].includes(item.kind)) return;
  return placePhoto({ title: item.title, near: item.city, dest: p.route.join(" "), kind: item.kind });
}
