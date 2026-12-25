"""Pull health places, settlements and landmarks out of an OpenStreetMap extract as JSON lines."""
import json
import sys

import osmium
from areas import LEVELS, Areas, codes

HEALTH = {"hospital", "clinic", "doctors"}
SETTLEMENTS = {"city", "town", "municipality", "village", "suburb", "quarter", "neighbourhood"}
# What people name when they are asked where they are. `spots.ts` picks from these.
LANDMARKS = {
    "shop": {"mall", "department_store"},
    "railway": {"station", "halt"},
    "aeroway": {"aerodrome", "terminal"},
    "amenity": {"bus_station", "ferry_terminal", "university", "college", "school", "place_of_worship",
                "marketplace", "townhall", "fountain", "conference_centre"},
    "leisure": {"park", "stadium"},
    "place": {"square"},
    "tourism": {"attraction", "museum", "theme_park", "zoo", "artwork"},
    "landuse": {"commercial", "retail"},
    "historic": {"monument", "fort", "castle", "church"},
    "memorial": {"obelisk"},
}
# Anything else with a Wikipedia article counts too, such as Rizal Park in Manila, which has no other
# tag. With one of these keys the article is about a road, a company or a whole province instead.
NOT_A_SPOT = {"highway", "waterway", "natural", "route", "power", "man_made", "bridge", "office", "boundary",
              "building", "amenity", "shop", "tourism", "historic", "place"}
KEEP = ("name", "alt_name", "official_name", "old_name", "short_name", "amenity", "healthcare",
        "place", "admin_level", "emergency", "phone", "contact:phone", "addr:city", "addr:province")
KEEP_SPOT = ("population", "wikidata", "wikipedia", "religion", "denomination", *LANDMARKS)


def wanted(tags, is_point):
    if "name" not in tags:
        return None
    if tags.get("amenity") in HEALTH or tags.get("healthcare") == "hospital" or tags.get("building") == "hospital":
        return "health"
    # The point of Caloocan is tagged as a boundary, but a point has no border.
    is_town = is_point and tags.get("place") in {"city", "town"}
    if tags.get("boundary") == "administrative" and tags.get("admin_level") in {"4", "6"} and not is_town:
        return "boundary"
    if tags.get("place") in SETTLEMENTS:
        return "settlement"
    if tags.get("admin_level") == "10" and (tags.get("boundary") == "administrative" or tags.get("place") == "hamlet"):
        return "barangay"
    if any(tags.get(key) in values for key, values in LANDMARKS.items()):
        return "landmark"
    if "wikipedia" in tags and not any(key in tags for key in NOT_A_SPOT):
        return "landmark"
    return None


def middle_and_metres(o):
    """The middle of a place, and how far it reaches."""
    if o.is_node():
        return o.lat, o.lon, 0
    lats, lons = [], []
    for ring in o.outer_rings():
        for n in ring:
            lats.append(n.lat)
            lons.append(n.lon)
    if not lats:
        return None
    metres = 111_000 * max(max(lats) - min(lats), max(lons) - min(lons))
    return (min(lats) + max(lats)) / 2, (min(lons) + max(lons)) / 2, round(metres)


def main(source, target):
    keys = osmium.filter.KeyFilter("name")
    fp = osmium.FileProcessor(source).with_areas(keys).with_filter(keys)
    shapes = osmium.geom.WKBFactory()
    areas = Areas()
    rows = []
    for o in fp:
        if not (o.is_node() or o.is_area()):
            continue
        if o.is_area() and o.tags.get("boundary") == "administrative" and o.tags.get("admin_level") in LEVELS:
            areas.add_shape(o.tags, shapes.create_multipolygon(o))
        kind = wanted(o.tags, o.is_node())
        found = kind and middle_and_metres(o)
        if not found:
            continue
        ident = f"n{o.id}" if o.is_node() else f"{'w' if o.from_way() else 'r'}{o.orig_id()}"
        rows.append((ident, kind, *found, dict(o.tags)))

    def points(test):
        return [(lat, lon, tags) for ident, _, lat, lon, _, tags in rows if ident[0] == "n" and test(tags)]

    areas.learn(towns=points(lambda tags: tags.get("place") in {"city", "town"} and tags.get("admin_level", "6") == "6"),
                barangays=points(lambda tags: tags.get("admin_level") == "10"))
    with open(target, "w") as out:
        for ident, kind, lat, lon, metres, tags in rows:
            row = {"id": ident, "kind": kind, "lat": round(lat, 6), "lon": round(lon, 6)}
            keep = KEEP
            if kind in {"settlement", "barangay", "landmark"}:
                row |= {"metres": metres, "in": areas.of(lat, lon, tags), "codes": list(codes(tags))}
                keep += KEEP_SPOT
            row["tags"] = {key: tags[key] for key in keep if key in tags}
            out.write(json.dumps(row, ensure_ascii=False) + "\n")


main(sys.argv[1], sys.argv[2])
