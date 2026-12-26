import { cityPoint } from "./storyGeography";

/** Label the actual photographed scene. The complete file and license history is in /places/credits.html. */
export type PlacePhoto = { src: string; label: string; credit: string; source: string };
type PhotoSubject = { title?: string; place?: string; dest?: string; near?: string; kind?: string };

const catalog = {
  "krabi": { label: "Krabi, Thailand", credit: "Mo Baghdadi (playserious) · CC0", source: "https://commons.wikimedia.org/wiki/File:Krabi,_Thailand_(Unsplash).jpg" },
  "ao-nang": { label: "Ao Nang Beach", credit: "Maksym Kozlenko · CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Long_tail_boat_arrives_to_Ao_Nang_beach_at_sunset.jpg" },
  "railay": { label: "Railay Beach", credit: "Vyacheslav Argenberg · CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:Railay,_Krabi,_Thailand.jpg" },
  "hong-island": { label: "Hong Island Lagoon", credit: "Vladimir Pankratov · CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Lagoon_of_Hong_island.jpg" },
  "ao-thalane": { label: "Ao Thalane", credit: "Christophe95 · CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Ao_Thalane.jpg" },
  "soi-rommanee": { label: "Soi Rommanee, Phuket Old Town", credit: "Slleong · CC0", source: "https://commons.wikimedia.org/wiki/File:Soi_Rommanee_2.jpg" },
  "thalang-road": { label: "Thalang Road, Phuket Old Town", credit: "Christophe95 · CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Thalang_Road_in_Old_Phuket_Town.jpg" },
  "maya-bay": { label: "Maya Bay, Phi Phi Leh", credit: "Vyacheslav Argenberg · CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:Maya_Bay,_Koh_Phi_Phi,_Krabi,_Thailand.jpg" },
  "phi-phi": { label: "Ko Phi Phi Don", credit: "Caitriana Nicholson · CC BY-SA 2.0", source: "https://commons.wikimedia.org/wiki/File:Koh_Phi_Phi_viewpoint_(4463474673).jpg" },
  "phra-nang": { label: "Phra Nang Beach", credit: "Farsai C. (clearsky) · CC0", source: "https://commons.wikimedia.org/wiki/File:In_the_clear_water_by_the_cliff_(Unsplash).jpg" },
  "ko-poda": { label: "Ko Poda", credit: "MarkBA · CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Ko_Poda_July_2018_3.jpg" },
  "black-crab": { label: "Black Crab Night Market, Krabi", credit: "Stefan Fussan · CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Black_Crab_Night_Market,_Krabi_SF0002.jpg" },
  "walking-street": { label: "Krabi Walking Street", credit: "Christophe95 · CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Krabi_Walking_Street_2.jpg" },
  "tiger-cave": { label: "Tiger Cave Temple, Krabi", credit: "Christophe95 · CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Wat_Tham_Suea_03.jpg" },
  "panajachel": { label: "Panajachel, Lake Atitlán", credit: "Bex Walton · CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:Panajachel_lake_sunset.jpg" },
  "atitlan": { label: "Lake Atitlán", credit: "chensiyuan · CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Panajachel_lake_atitlan.JPG" },
  "antigua": { label: "Santa Catalina Arch, Antigua Guatemala", credit: "Chad Davis · CC BY-SA 2.0", source: "https://commons.wikimedia.org/wiki/File:Santa_Catalina_Arch_-_Antigua_Guatemala_Feb_2020.jpg" },
  "acatenango": { label: "Volcán de Fuego from Acatenango", credit: "Bex Walton · CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:Up_early_to_watch_the_sunrise_over_Fuego_from_Acatenango_summit.jpg" },
} as const;

type Scene = keyof typeof catalog;
function photo(id: Scene): PlacePhoto {
  return { ...catalog[id], src: `/places/${id}.jpg` };
}

const fold = (text = "") => text.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const hospitality = /\b(?:hotel|hostel|airbnb|guesthouse|resort|villa|restaurant|cafe|bar|pub|spa|clinic|airport|pier|terminal|check in|check out|pickup|drop off|transfer)\b/;
const sights: [RegExp, Scene][] = [
  [/\b(?:koh? hong|hong (?:islands?|lagoon))\b/, "hong-island"],
  [/\b(?:ao tha ?lane?|ao tha len|thalane bay)\b/, "ao-thalane"],
  [/\b(?:maya (?:bay|beach)|phi phi (?:le|leh|ley))\b/, "maya-bay"],
  [/\bphi phi\b/, "phi-phi"],
  [/\b(?:koh? poda|poda island)\b/, "ko-poda"],
  [/\bphra nang(?: cave)? beach\b/, "phra-nang"],
  [/\b(?:railay|rai leh)\b/, "railay"],
  [/\b(?:ao ?nang beach|sunset (?:at |in )?ao ?nang|ao ?nang sunset)\b/, "ao-nang"],
  [/\bthalang (?:road|rd)\b/, "thalang-road"],
  [/\b(?:soi romma?n(?:ee|i)|phuket old town|old (?:town phuket|phuket town))\b/, "soi-rommanee"],
  [/\b(?:black crab night market|krabi (?:town )?night market)\b/, "black-crab"],
  [/\bkrabi (?:town )?(?:weekend |night )?walking street\b/, "walking-street"],
  [/\b(?:lake atitlan|lago (?:de )?atitlan)\b/, "atitlan"],
  [/\b(?:santa catalina arch|arco de santa catalina)\b/, "antigua"],
  [/\bacatenango\b/, "acatenango"],
];

function sight(name: string, context: string): Scene | undefined {
  if (!name || hospitality.test(name)) return;
  // Tiger Cave Temple has a namesake in another province.
  if (/\b(?:tiger cave temple|wat tham su[ea]a)\b/.test(name) && /\b(?:krabi|ao ?nang)\b/.test(context)) return "tiger-cave";
  if (/\batitlan\b/.test(name) && /\b(?:guatemala|panajachel)\b/.test(context)) return "atitlan";
  return sights.find(([pattern]) => pattern.test(name))?.[1];
}

/** Broad views are cover art only. A city's beach must never stand in for a named restaurant or hotel. */
function region(text: string): Scene | undefined {
  if (!text || hospitality.test(text)) return;
  const exact = sight(text, text);
  if (exact) return exact;
  if (text === "guatemala") return "panajachel";
  const match = /\b(?:krabi|ao ?nang|phuket|panajachel|atitlan|antigua guatemala)\b/.exec(text)?.[0];
  switch (match) {
    case "krabi": return "krabi";
    case "aonang":
    case "ao nang": return "ao-nang";
    case "phuket": return "soi-rommanee";
    case "antigua guatemala": return "antigua";
    case "atitlan": return "atitlan";
    case "panajachel": return "panajachel";
  }
}

/** Pure local lookup. Unrecognized stops remain unillustrated rather than inheriting a destination photo. */
export function placePhoto({ title, place, dest, near, kind }: PhotoSubject): PlacePhoto | undefined {
  if (kind === "destination") {
    const id = region(fold(dest || title));
    return id && photo(id);
  }
  if (kind === "stay" || kind === "flight") return;
  const name = fold(place);
  const action = fold(title);
  if (hospitality.test(name) || hospitality.test(action)) return;
  const context = [name, action, fold(near || dest)].join(" ");
  const id = sight(action, context) ?? sight(name, context);
  if (!id) return;
  if (kind === "food" && id !== "walking-street" && id !== "black-crab") return;
  return photo(id);
}

/** Only short public place labels may leave the app during a photo lookup.
 * Never use a street address, booking reference, personal note, link, or coordinates as a search query. */
export function photoSearchLabel(value?: string | null): string {
  const label = value?.normalize("NFC").trim().replace(/\s+/gu, " ") ?? "";
  if (label.length > 100 || !/\p{L}/u.test(label)) return "";
  if (/[^\p{L}\p{M}0-9 .,'’&()‐–—-]|\d{3}|\d[ .-]\d|^\d|\bwww\./iu.test(label)) return "";
  if (/\b(?:street|st|road|rd|lane|ln|drive|dr|ave|avenue|boulevard|blvd|terrace|court|highway|hwy|soi|calle|avenida|rua|rue|via|strasse)\.?(?:,|\s|$)/iu.test(label)) return "";
  if (/\b(?:tbd|tba|unknown|undecided|clinic|hospital|dental|dentist|doctor|medical|surgery|appointment|home|private|passport|confirmation|booking|reference|reservation|passcode|password|pin|phone|email|room|unit|apt|apartment|airbnb|pickup|airport transfer)\b/i.test(label)) return "";
  return label;
}

/** Address suffixes can still include a street, building or a person's name.
 * Return only the public directory's canonical location, never a raw suffix. */
export function publicPhotoLocality(value?: string | null): string {
  if (!value) return "";
  for (const part of [value, ...value.split(",")]) {
    const point = cityPoint(part);
    if (point) return point.name;
  }
  return "";
}
