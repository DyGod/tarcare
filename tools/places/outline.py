"""Draws the outline of the areas that build.ts took in after Luzon, Cebu and the Davao Region.

The borders of provinces on the map reach out to sea, so together they also hold the small islands.
"""
import json
import sys

import osmium
from shapely import wkb
from shapely.ops import unary_union

# The same areas as COVERED in build.ts, by their names on the map. An independent city is in no province.
PROVINCES = {
    "Aklan", "Antique", "Capiz", "Guimaras", "Iloilo", "Negros Occidental", "Negros Oriental",
    "Zamboanga del Norte", "Zamboanga del Sur", "Zamboanga Sibugay",
    "Bukidnon", "Camiguin", "Lanao del Norte", "Misamis Occidental", "Misamis Oriental",
    "Cotabato", "Sarangani", "South Cotabato", "Sultan Kudarat",
    "Lanao del Sur", "Maguindanao del Norte", "Maguindanao del Sur", "Special Geographic Area",
}
CITIES = {"Bacolod", "Cagayan de Oro", "Cotabato City", "General Santos", "Iligan", "Iloilo City", "Zamboanga City"}
# In degrees, about 2 km. It closes the gaps with the outlines drawn by hand, and never goes into a
# province that we do not cover.
WIDER = 0.02
# About 600 m.
ROUGHLY = 0.006


def main(source, target):
    borders = osmium.filter.TagFilter(("boundary", "administrative"))
    shapes = osmium.geom.WKBFactory()
    ours, others = {}, []
    for o in osmium.FileProcessor(source).with_areas(borders).with_filter(borders):
        level, name = o.tags.get("admin_level"), o.tags.get("name")
        if not o.is_area() or level not in {"4", "6"}:
            continue
        if level == "4" and name in PROVINCES or level == "6" and name in CITIES:
            if name in ours:
                raise SystemExit(f"The map has {name} twice.")
            ours[name] = wkb.loads(shapes.create_multipolygon(o), hex=True)
        elif level == "4":
            others.append(wkb.loads(shapes.create_multipolygon(o), hex=True))
    if missing := (PROVINCES | CITIES) - ours.keys():
        raise SystemExit(f"Not on the map: {', '.join(sorted(missing))}")
    area = unary_union(list(ours.values()))
    area = unary_union([area, area.buffer(WIDER) - unary_union(others)]).simplify(ROUGHLY)
    rings = [ring for part in getattr(area, "geoms", [area]) for ring in (part.exterior, *part.interiors)]
    # A sliver between two borders is no place where someone can be.
    rings = [ring for ring in rings if ring.envelope.area > 10 * WIDER**2]
    rows = ["  " + json.dumps([[round(lat, 3), round(lon, 3)] for lon, lat in ring.coords[:-1]]) + "," for ring in rings]
    with open(target, "w") as out:
        out.write("// Made by tools/places/outline.py. Do not edit it by hand.\n// prettier-ignore\n")
        out.write("export const SOUTH: [lat: number, lon: number][][] = [\n" + "\n".join(rows) + "\n];\n")
    print(f"{len(rings)} rings, {sum(len(ring.coords) - 1 for ring in rings)} corners")


main(sys.argv[1], sys.argv[2])
