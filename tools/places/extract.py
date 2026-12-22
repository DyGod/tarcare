"""Pull health places and settlements out of an OpenStreetMap extract as JSON lines."""
import json
import sys

import osmium

HEALTH = {"hospital", "clinic", "doctors"}
SETTLEMENTS = {"city", "town", "municipality", "village", "suburb", "quarter", "neighbourhood"}
KEEP = ("name", "alt_name", "official_name", "old_name", "short_name", "amenity", "healthcare",
        "place", "admin_level", "emergency", "phone", "contact:phone", "addr:city", "addr:province")


def wanted(tags):
    if "name" not in tags:
        return None
    if tags.get("amenity") in HEALTH or tags.get("healthcare") == "hospital" or tags.get("building") == "hospital":
        return "health"
    if tags.get("boundary") == "administrative" and tags.get("admin_level") in {"4", "6"}:
        return "boundary"
    if tags.get("place") in SETTLEMENTS:
        return "settlement"
    return None


def middle(o):
    if o.is_node():
        return o.lat, o.lon
    lats, lons = [], []
    for ring in o.outer_rings():
        for n in ring:
            lats.append(n.lat)
            lons.append(n.lon)
    if not lats:
        return None
    return (min(lats) + max(lats)) / 2, (min(lons) + max(lons)) / 2


def main(source, target):
    keys = osmium.filter.KeyFilter("name")
    fp = osmium.FileProcessor(source).with_areas(keys).with_filter(keys)
    with open(target, "w") as out:
        for o in fp:
            if not (o.is_node() or o.is_area()):
                continue
            kind = wanted(o.tags)
            if not kind:
                continue
            point = middle(o)
            if not point:
                continue
            lat, lon = point
            ident = f"n{o.id}" if o.is_node() else f"{'w' if o.from_way() else 'r'}{o.orig_id()}"
            tags = {k: o.tags[k] for k in KEEP if k in o.tags}
            out.write(json.dumps({"id": ident, "kind": kind, "lat": round(lat, 6), "lon": round(lon, 6), "tags": tags}, ensure_ascii=False) + "\n")


main(sys.argv[1], sys.argv[2])
