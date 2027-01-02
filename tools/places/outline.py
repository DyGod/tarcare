"""Draws the outline of the Philippines, where people can search.

The borders of provinces and regions on the map reach out to sea, so together they also hold the small
islands. The sea between the islands counts too, because someone can be on a boat.
"""
import json
import sys

import osmium
from shapely import Polygon, wkb
from shapely.ops import unary_union

# In degrees. About 2 km wider, so that no beach is outside, and true to about 1 km.
WIDER = 0.02
ROUGHLY = 0.01


def main(source, target):
    borders = osmium.filter.TagFilter(("boundary", "administrative"))
    shapes = osmium.geom.WKBFactory()
    # Independent cities are in no province, but they are in a region.
    parts = [
        wkb.loads(shapes.create_multipolygon(o), hex=True)
        for o in osmium.FileProcessor(source).with_areas(borders).with_filter(borders)
        if o.is_area() and o.tags.get("admin_level") in {"3", "4"}
    ]
    area = unary_union(parts).buffer(WIDER)
    whole = unary_union([Polygon(part.exterior) for part in getattr(area, "geoms", [area])]).simplify(ROUGHLY)
    rings = [part.exterior for part in getattr(whole, "geoms", [whole])]
    rows = ["  " + json.dumps([[round(lat, 2), round(lon, 2)] for lon, lat in ring.coords[:-1]]) + "," for ring in rings]
    with open(target, "w") as out:
        out.write("// Made by tools/places/outline.py. Do not edit it by hand.\n// prettier-ignore\n")
        out.write("export const PHILIPPINES: [lat: number, lon: number][][] = [\n" + "\n".join(rows) + "\n];\n")
    print(f"{len(rings)} rings, {sum(len(ring.coords) - 1 for ring in rings)} corners")


main(sys.argv[1], sys.argv[2])
