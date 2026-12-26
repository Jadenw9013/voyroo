# Guest story maps

`StoryMap` renders a north-up regional overview in the slideshow and proposal. Invitations use public place centers matched to reviewed labels only. The classic read-only guide can also use a stop pin already visible on its public itinerary. Never supply private itinerary pins, street addresses, reservation details or guest names. The component validates coordinates, but its callers decide which places guests may see.

All projection and label placement happen in the browser. The map sends no locations to outside providers. Regional detail loads from one to four same-origin 60° sheets under `/atlas/v1-*.json`. Requests omit credentials and referrers. A sheet number identifies a broad region. In-memory caching holds only static land, water, river and border paths.

The bundled world outline handles long journeys, the first paint and regional file failures. Missing or invalid locations produce no pin. The highlighted stop takes priority when labels collide. Nearby dots can be omitted without moving them, and the accessible description retains all valid names. The overview uses an equirectangular projection adjusted to the midpoint latitude. Scale is approximate, with more distortion near the poles. Coastlines are generalized and may omit small islands. Use the itinerary map for navigation.

## Data and license

[Tools and data from Natural Earth are public domain](https://www.naturalearthdata.com/about/terms-of-use/). The [source vector files](https://github.com/nvkelso/natural-earth-vector/tree/ca96624a56bd078437bca8184e78163e5039ad19/geojson) provide land at 1:110m and 1:10m, lakes and major rivers at 1:10m, and borders at 1:50m. The build script checks the original checksums, simplifies the geometry, divides it into overlapping sheets, and encodes SVG paths in thousandths of a degree. No source feature metadata or scripts are shipped.

The Andaman coast in sheet 10 uses the [Thailand administrative boundaries](https://data.humdata.org/dataset/cod-ab-tha) from the Royal Thai Survey Department via the International Committee of the Red Cross and OCHA Field Information Services Section, licensed under [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/). [GeoThai](https://github.com/GeoThai/boundaries/blob/5ca5700f2079d1055556cbbd4d0758e834cccb74/NOTICE) simplified and dissolved the boundaries by province. Voyroo retains only coastline geometry in the area of Phuket and Krabi. It clips, dissolves and simplifies these polygons and merges them with the regional background. Keep the visible Map credits link and `public/atlas/credits.html` with this adaptation.

## Rebuild

The generated assets are checked in. Only maintainers refreshing the data need Python and Shapely. The original build used Python 3.14 and Shapely 2.2.0. Run from the project root.

```sh
folder="$(mktemp -d)"
python3 -m venv "$folder/env"
"$folder/env/bin/python" -m pip install shapely==2.2.0
revision=ca96624a56bd078437bca8184e78163e5039ad19
for layer in 10m_land 110m_land 10m_lakes 10m_rivers_lake_centerlines 50m_admin_0_boundary_lines_land
do
  curl --fail --location "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/$revision/geojson/ne_$layer.geojson" --output "$folder/$layer.geojson"
done
curl --fail --location "https://raw.githubusercontent.com/GeoThai/boundaries/5ca5700f2079d1055556cbbd4d0758e834cccb74/provinces.geojson" --output "$folder/thai-provinces.geojson"
"$folder/env/bin/python" scripts/build-story-atlas.py "$folder"
npx vitest run src/features/share/storyMapLayout.test.ts
```

Review changes to every sheet when updating the source revision. Bump the filename version in the script, client and tests together if the encoding changes.
