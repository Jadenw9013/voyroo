"""Build the optional local slideshow atlas using Python 3 + Shapely 2.2.

Run manually with the credited Natural Earth and GeoThai data files.
This is an asset preparation tool. It is never needed by Node or CI.
See docs/STORY-ATLAS.md for sources, license and rendering assumptions.
"""
from hashlib import sha256
from pathlib import Path
import json
import sys

import shapely as geo

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(sys.argv[1])
OUT = ROOT / "public" / "atlas"
OUT.mkdir(parents=True, exist_ok=True)
HASHES = {
    "thai-provinces": "26741e78228724f03f39c35648027034c75faaeb4fed6db0cb0b44e517a93eac",
    "10m_lakes": "2d036f53dedec578001c5c30c2959ee7d4eebc1306900fa4367c49929ec8f2d9",
    "10m_land": "1ac90796408bc6ad6911d69448485d3c4dbf2190370080368a09976e1c9f7416",
    "10m_rivers_lake_centerlines": "bb854a900ecbd3b408df46d5e16e3e0f974ba55993f9d8b5c26e855273c0905a",
    "110m_land": "9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9",
    "50m_admin_0_boundary_lines_land": "2faac4f6b34386f3d21b6e018cf151f241f00e5c936d44dd17d7d9bfb147fa48",
}


def load(layer, tolerance, major_only=False):
    data = (SOURCE / f"{layer}.geojson").read_bytes()
    if sha256(data).hexdigest() != HASHES[layer]:
        raise ValueError(f"Review the new source for {layer} before rebuilding.")
    collection = json.loads(data)
    if major_only:
        collection["features"] = [f for f in collection["features"] if f["properties"]["scalerank"] <= 6]
    features = geo.get_parts(geo.from_geojson(json.dumps(collection)))
    parts = geo.get_parts(geo.make_valid(features))
    return geo.simplify(parts, tolerance)


def path(line, closed=False):
    # Absolute subpath starts and relative deltas in thousandths of a degree.
    points = [(round(x * 1000), round(-y * 1000)) for x, y in line.coords]
    if closed:
        points.pop()
    segments = [f"{b-x} {c-y}" for (x, y), (b, c) in zip(points, points[1:]) if x != b or y != c]
    if len(segments) < (2 if closed else 1):
        return ""
    return f"M{points[0][0]} {points[0][1]}l" + " ".join(segments) + ("z" if closed else "")


def encode(parts):
    paths = []
    for shape in parts:
        if shape.is_empty:
            continue
        if shape.geom_type == "Polygon":
            paths.append(path(shape.exterior, True))
            paths.extend(path(ring, True) for ring in shape.interiors)
        elif shape.geom_type == "LineString":
            paths.append(path(shape))
        elif hasattr(shape, "geoms"):
            paths.append(encode(shape.geoms))
    return "".join(paths)


def write(file, obj):
    file.write_text(json.dumps(obj, separators=(",", ":")) + "\n")


# Royal Thai Survey Department via OCHA / GeoThai, CC BY 3.0 IGO.
# Drop all names and internal province borders and keep only the coastline.
# Edges meet the global shore within the 0.001-degree output precision.
# See public/atlas/credits.html before reusing this adaptation elsewhere.
andaman = geo.box(97.1, 7.174, 99.8, 8.811)
provinces = load("thai-provinces", 0)
coast = geo.union_all(geo.intersection(provinces[geo.intersects(provinces, andaman)], andaman))
coast = geo.simplify(coast, .00065)

write(ROOT / "src/features/share/story-world.json", encode(load("110m_land", .08)))
layers = {
    "land": load("10m_land", .0065),
    "water": load("10m_lakes", .008),
    "rivers": load("10m_rivers_lake_centerlines", .012, True),
    "borders": load("50m_admin_0_boundary_lines_land", .017),
}
for j, south in enumerate(range(-90, 90, 60)):
    for i, west in enumerate(range(-180, 180, 60)):
        # A small bleed prevents hairlines between neighboring sheets.
        box = geo.box(west - .015, south - .015, west + 60.015, south + 60.015)
        tile = {}
        for layer, shapes in layers.items():
            visible = shapes[geo.intersects(shapes, box)]
            clip = geo.intersection(visible, box)
            if layer == "land":
                region = geo.union_all(clip)
                if box.contains(andaman):
                    region = region.difference(andaman).union(coast)
                clip = [region]
            tile[layer] = encode(clip)
        write(OUT / f"v1-{j * 6 + i}.json", tile)
