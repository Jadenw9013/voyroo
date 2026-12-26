import { describe, expect, it } from "vitest";
import { cityPoint, routePoints } from "./storyGeography";

describe("public story geography", () => {
  it("uses approved place names, preserves the route order and de-duplicates aliases", () => {
    const names = ["Krabi Province", "Ao Nang, Thailand", "กระบี่", "Railay Beach", "Koh Hong", "Hong Island Lagoon", "KLCC"];
    const points = routePoints(names);
    expect(points.map((p) => p.name)).toEqual(["Krabi", "Ao Nang", "Railay Beach", "Hong Island", "Kuala Lumpur City Centre"]);
    expect(points[0]).toMatchObject({ lat: 8.05, lng: 98.91 });
    expect(cityPoint("   ao   NANG , Thailand ")).toEqual(points[1]);
    expect(cityPoint("台中")).toEqual(cityPoint("Taichung, Taiwan"));
    expect(cityPoint("Lake Atitlan")).toEqual(cityPoint("Lake Atitlán"));
  });
  it("does not send addresses, coordinates or conflicting locations to the map", () => {
    const names = [
      "Krabi Heritage Hotel",
      "12 Krabi Road",
      "Paris, Texas",
      "Krabi, Malaysia",
      "98.91, 8.05",
      "Pickup at Maya Bay",
      "https://example.test/Krabi",
      "Thailand",
      "Krabi → Phuket",
    ];
    expect(routePoints(names)).toEqual([]);
    expect(cityPoint("Phuket Old Town")).not.toEqual(cityPoint("Phuket"));
  });
  it("recognizes the precise landmark captions on the regional photos", () => {
    const labels = [
      "Krabi, Thailand",
      "Ao Nang Beach",
      "Railay Beach",
      "Hong Island Lagoon",
      "Ao Thalane",
      "Soi Rommanee, Phuket Old Town",
      "Thalang Road, Phuket Old Town",
      "Maya Bay, Phi Phi Leh",
      "Ko Phi Phi Don",
      "Phra Nang Beach",
      "Ko Poda",
      "Black Crab Night Market, Krabi",
      "Krabi Walking Street",
      "Tiger Cave Temple, Krabi",
      "Panajachel, Lake Atitlán",
      "Lake Atitlán",
      "Santa Catalina Arch, Antigua Guatemala",
      "Volcán de Fuego from Acatenango",
    ];
    expect(labels.filter((label) => !cityPoint(label))).toEqual([]);
  });
});
