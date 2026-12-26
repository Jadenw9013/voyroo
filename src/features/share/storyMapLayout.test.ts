import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapLayout, mapPoints, type StoryPoint } from "./storyMapLayout";
import world from "./story-world.json";

const point = (name: string, lat: number, lng: number): StoryPoint => ({ id: name, name, lat, lng });
const krabi = point("Krabi", 8.07, 98.91);
const islands = [
  krabi,
  point("Ao Nang", 8.04, 98.81),
  point("Railay Beach", 8.01, 98.84),
  point("Ko Phi Phi", 7.74, 98.77),
  point("Phuket", 7.88, 98.39),
  point("Ko Lanta", 7.57, 99.05),
];

describe("guest story atlas", () => {
  it("discards invalid locations, empty names, and duplicate identifiers", () => {
    expect(
      mapPoints([
        krabi,
        point("Krabi", 14, 55),
        point(" ", 8, 10),
        point("Missing", 0, 0),
        point("Unknown", NaN, 0),
        point("Out of range", -91, 180),
        point("Bad longitude", 6, 182),
      ]),
    ).toEqual([krabi]);
  });

  it("shows only the world when no location can be confirmed", () => {
    const result = mapLayout([], undefined, 360, 220);
    expect(result.sheets).toEqual([]);
    expect(result.labels).toEqual([]);
    expect(result.worlds).toEqual([0]);
    expect(result.grid).not.toMatch(/NaN|Infinity/);
  });

  it("centers a lone stop and requests only the regional, public sheet", () => {
    const result = mapLayout([krabi], krabi.id, 320, 196);
    expect(result.labels[0].x).toBeCloseTo(160);
    expect(result.labels[0].label?.text).toBe("Krabi");
    expect(result.sheets).toEqual([{ key: 10, offset: 0 }]);
    expect(result.scaleWidth).toBeCloseTo((result.scaleKm / 111.2) * result.sy);
  });

  it("uses a broader view of the bundled land when detail is unavailable", () => {
    const fallback = mapLayout([krabi], krabi.id, 320, 196, false, true);
    expect(fallback.sheets).toEqual([]);
    expect(fallback.worlds).toEqual([0]);
    expect(fallback.scaleKm).toBeGreaterThan(mapLayout([krabi], krabi.id, 320, 196).scaleKm);
    expect(fallback.labels[0].label?.text).toBe("Krabi");
  });

  it("preserves the selected pin without shifting co-located stops", () => {
    const active = point("Active", krabi.lat, krabi.lng);
    const result = mapLayout([krabi, active], active.id, 380, 230);
    expect(result.labels).toHaveLength(1);
    expect(result.labels[0].active).toBe(true);
    expect(result.labels[0].label?.text).toBe("Active");
    expect(result.labels[0].x).toBeCloseTo(result.x0 + active.lng * result.sx);
    expect(result.labels[0].y).toBeCloseTo(result.y0 - active.lat * result.sy);
  });

  it("uses the nearby side of the date line and includes both sheets", () => {
    const fiji = point("Fiji", -16.25, 179.2);
    const samoa = point("Samoa", -13.8, -171.75);
    const result = mapLayout([fiji, samoa], undefined, 610, 370);
    expect(result.sheets).toEqual([
      { key: 11, offset: 0 },
      { key: 6, offset: 360 },
    ]);
    expect(result.labels[0].x).toBeLessThan(result.labels[1].x);
    expect(result.labels[1].y).toBeLessThan(result.labels[0].y);
    expect(result.labels[1].x - result.labels[0].x).toBeCloseTo(9.05 * result.sx);
    expect(samoa.lng).toEqual(-171.75);
  });

  it("fits a flight across the Pacific without fetching a globe of detail", () => {
    const result = mapLayout([point("Seattle", 47.61, -122.33), point("Taipei", 25.02, 121.5), krabi], undefined, 810, 370);
    expect(result.sheets).toEqual([]);
    expect(result.worlds).toEqual([0, 360]);
    expect(result.labels).toHaveLength(3);
  });

  it.each([
    [150, 90],
    [320, 155],
    [330, 310],
    [410, 730],
    [760, 410],
    [1300, 690],
  ])("keeps labels in bounds on a %i by %i map", (w, h) => {
    const active = point("A long label, including 山と湖 and ภูเก็ต ประเทศไทย", krabi.lat, krabi.lng);
    const result = mapLayout([...islands, active], active.id, w, h);
    expect(result.labels[0].label?.text).toMatch(/^A.*…$/u);
    for (const { x, y, label } of result.labels) {
      expect(x).toBeGreaterThan(0);
      expect(y).toBeGreaterThan(0);
      expect(x).toBeLessThan(w);
      expect(y).toBeLessThan(h);
      if (!label) continue;
      expect(label.x - label.width / 2).toBeGreaterThan(0);
      expect(label.x + label.width / 2).toBeLessThan(w);
      expect(label.y - result.font / 2).toBeGreaterThan(0);
      expect(label.y + result.font / 2).toBeLessThan(h);
    }
  });

  it.each([
    [320, 254],
    [390, 363],
    [840, 646],
  ])("keeps nearby Andaman markers and names clear at %i × %i", (w, h) => {
    const stops = [
      point("Ao Nang", 8.04, 98.81),
      point("Hong Island", 8.08, 98.68),
      point("Railay Beach", 8.01, 98.84),
      point("Ao Thalane", 8.14, 98.75),
      point("Phuket Old Town", 7.88, 98.39),
    ];
    for (const active of [undefined, "Ao Nang", "Railay Beach"]) {
      const map = mapLayout(stops, active, w, h);
      expect(map.labels).toHaveLength(stops.length);
      if (active) expect(map.labels[0].label?.text).toBe(active);
      for (const { label, name } of map.labels) {
        expect(label?.text).toBe(name);
        if (!label) continue;
        for (const pin of map.labels) {
          const dx = Math.max(0, Math.abs(pin.x - label.x) - label.width / 2);
          const dy = Math.max(0, Math.abs(pin.y - label.y) - map.font / 2 - 4);
          expect(Math.hypot(dx, dy)).toBeGreaterThan(pin.active ? 11 : 7);
        }
      }
    }
  });

  it("retains the adapted coastline's attribution and private links", () => {
    const credit = readFileSync("public/atlas/credits.html", "utf8");
    expect(credit).toContain("Royal Thai Survey Department");
    expect(credit).toContain("https://creativecommons.org/licenses/by/3.0/igo/");
    for (const [link] of credit.matchAll(/<a [^>]+>/g)) expect(link).toContain('referrerpolicy="no-referrer"');
  });

  it("uses only local SVG path data for all atlas assets", () => {
    const commands = /^[M0-9l z-]*$/;
    expect(world).toMatch(commands);
    for (let key = 0; key < 18; key++) {
      const sheet = JSON.parse(readFileSync(`public/atlas/v1-${key}.json`, "utf8"));
      expect(Object.keys(sheet)).toEqual(["land", "water", "rivers", "borders"]);
      expect(sheet.land).toContain("M");
      for (const layer of Object.values(sheet)) expect(layer).toMatch(commands);
    }
  });
});
