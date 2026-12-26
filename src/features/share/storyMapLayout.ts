import { validLatLng } from "@/domain/geo";
import type { StoryPoint } from "@/domain/storyGeography";

export type { StoryPoint } from "@/domain/storyGeography";

export function mapPoints(points: readonly StoryPoint[]) {
  const seen = new Set<string>();
  return points.filter(({ id, name, lat, lng }) => {
    if (!id || typeof name !== "string" || !name.trim() || seen.has(id) || !validLatLng(lat, lng)) return false;
    seen.add(id);
    return true;
  });
}

// Cut the globe at the widest empty interval. Fiji and Samoa stay neighbors.
function wrapped(points: readonly StoryPoint[]) {
  if (!points.length) return [];
  const xs = points.map((p) => p.lng).sort((a, b) => a - b);
  let first = xs[0];
  let gap = first + 360 - xs[xs.length - 1];
  for (let i = 1; i < xs.length; i++) {
    if (xs[i] - xs[i - 1] > gap) {
      gap = xs[i] - xs[i - 1];
      first = xs[i];
    }
  }
  return points.map((p) => ({ ...p, lng: p.lng < first ? p.lng + 360 : p.lng }));
}

type Box = { x: number; y: number; w: number; h: number };
const intersects = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
type Pin = StoryPoint & { x: number; y: number; active: boolean };
type Label = { text: string; x: number; y: number; width: number };

function shortened(name: string, font: number, limit: number) {
  // Leave room for wider glyphs in local scripts and short English names.
  let s = "",
    width = 0;
  for (const c of name.trim()) {
    const add = font * (/[^\u0000-\u024f]/.test(c) ? 1.08 : /[MW@]/.test(c) ? 0.91 : /[iltf r:.,]/.test(c) ? 0.37 : 0.64);
    if (width + add + font > limit) return { text: s.trimEnd() + "…", width: width + font };
    width += add;
    s += c;
  }
  return { text: s, width };
}

function labelPins(pins: Pin[], w: number, h: number, font: number, dense: boolean) {
  const frame: Box[] = !dense ? [{ x: w - 52, y: 0, w: 52, h: 66 }] : [{ x: w - 92, y: h - 23, w: 92, h: 23 }];
  const marker = (p: Pin) => {
    const r = p.active ? 12 : 8;
    return { x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r };
  };
  const occupied: Box[] = [...frame, ...pins.map(marker)];
  const labels: (Pin & { label: Label | null })[] = [];
  let placed = 0;
  let selected: Box | undefined;
  for (const pin of pins) {
    if (selected && intersects(selected, marker(pin))) continue;
    const { text, width } = shortened(pin.name, font, Math.min(w * 0.66, 245));
    const lw = width + 12,
      lh = font + 10;
    const x = Math.max(5, Math.min(w - lw - 5, pin.x - lw / 2));
    const candidates = [
      { x: pin.x + 14, y: pin.y - lh / 2 },
      { x: pin.x - lw - 14, y: pin.y - lh / 2 },
      { x, y: pin.y - lh - 13 },
      { x, y: pin.y + 13 },
    ]
      .map((pos) => ({ ...pos, w: lw, h: lh }))
      .filter(
        (b) =>
          b.x >= 4 &&
          b.x + b.w <= w - 4 &&
          b.y >= 5 &&
          b.y + b.h <= h - (dense ? 4 : 28) &&
          !frame.some((t) => intersects(t, b)),
      );
    // The featured stop comes first. In a tight crop it's more useful to
    // omit a neighboring dot than to lose the featured stop's name.
    const box =
      placed < (dense ? 3 : 9) &&
      (candidates.find((b) => !occupied.some((t) => intersects(t, b))) ?? (pin.active ? candidates[0] : undefined));
    if (box) {
      if (pin.active) selected = box;
      placed++;
      occupied.push(box);
      labels.push({ ...pin, label: { text, x: box.x + box.w / 2, y: box.y + box.h / 2, width: box.w } });
    } else labels.push({ ...pin, label: null });
  }
  return labels;
}

function stepBelow(n: number) {
  const tens = 10 ** Math.floor(Math.log10(n));
  return (n >= 5 * tens ? 5 : n >= 2 * tens ? 2 : 1) * tens;
}

/** A local equirectangular projection with true scale at the central latitude.
 * All geometry and approved pins use the same transform. No inferred routes. */
export function mapLayout(
  input: readonly StoryPoint[],
  activeId: string | undefined,
  w: number,
  h: number,
  compact = false,
  regionalFallback = false,
) {
  const points = wrapped(mapPoints(input));
  const dense = compact || h < 170 || w < 250;
  const font = dense ? 13 : w < 470 ? 15 : w < 760 ? 17 : 19;
  const xs = points.map((p) => p.lng),
    ys = points.map((p) => p.lat);
  const west = points.length ? Math.min(...xs) : -180,
    east = points.length ? Math.max(...xs) : 180;
  const south = points.length ? Math.min(...ys) : -70,
    north = points.length ? Math.max(...ys) : 80;
  const midX = (west + east) / 2,
    midY = (south + north) / 2;
  const ratio = Math.max(0.19, Math.cos((midY * Math.PI) / 180));
  const insetX = Math.min(w * 0.24, Math.max(38, w * 0.16)),
    insetY = Math.min(h * 0.25, Math.max(36, h * 0.18));
  const scale = points.length
    ? Math.min(
        (w - insetX * 2) / Math.max((east - west) * ratio, regionalFallback ? 9 : 0.4),
        (h - insetY * 2) / Math.max(north - south, regionalFallback ? 7 : 0.32),
      )
    : Math.min(w / 370, h / 180);
  const sx = scale * ratio;
  const x0 = w / 2 - midX * sx,
    y0 = (dense ? 0.5 : 0.48) * h + midY * scale;
  const left = -x0 / sx,
    right = (w - x0) / sx,
    bottom = (y0 - h) / scale,
    top = y0 / scale;
  const pins: Pin[] = [];
  const ordered = points
    .map((p) => ({ ...p, x: x0 + p.lng * sx, y: y0 - p.lat * scale, active: p.id === activeId }))
    .sort((a, b) => Number(b.active) - Number(a.active));
  for (const pin of ordered) {
    // Never displace an overlapping place to invented coordinates.
    if (!pins.some((p) => Math.hypot(pin.x - p.x, pin.y - p.y) < (p.active ? 19 : 15))) pins.push(pin);
    if (pins.length === 36) break;
  }
  const sheets: { key: number; offset: number }[] = [];
  const worlds: number[] = [];
  const overview = regionalFallback || !points.length || right - left > 60 || top - bottom > 60;
  // Cover one world only on very wide layouts, and copies split by the date line.
  const first = Math.floor((Math.max(left, midX - 180) + 180) / 360);
  const last = Math.ceil((Math.min(right, midX + 180) + 180) / 360) - 1;
  for (let world = first; world <= last; world++) {
    const offset = world * 360;
    worlds.push(offset);
    if (overview) continue;
    for (let col = 0; col < 6; col++) {
      const lng = offset - 180 + col * 60;
      if (lng >= right || lng + 60 <= left) continue;
      for (let row = 0; row < 3; row++) {
        const lat = -90 + row * 60;
        if (lat < top && lat + 60 > bottom) sheets.push({ key: row * 6 + col, offset });
      }
    }
  }
  const interval = stepBelow(Math.max(68, Math.min(w, h) / 2.6) / scale);
  const grid: string[] = [];
  for (let lon = Math.ceil(left / interval) * interval; lon < right && grid.length < 22; lon += interval)
    grid.push(`M${x0 + lon * sx} 0V${h}`);
  for (let lat = Math.ceil(bottom / interval) * interval; lat < top && grid.length < 44; lat += interval)
    grid.push(`M0 ${y0 - lat * scale}H${w}`);
  const km = stepBelow((Math.min(w * 0.22, 115) / scale) * 111.2);
  return {
    font,
    dense,
    labels: labelPins(pins, w, h, font, dense),
    x0,
    y0,
    sx,
    sy: scale,
    sheets,
    worlds,
    grid: grid.join(""),
    scaleKm: km,
    scaleWidth: (km / 111.2) * scale,
  };
}
