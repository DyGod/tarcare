"""Says which city or town, and which province, a point is in."""
import re
import unicodedata
from collections import Counter, defaultdict

from shapely import Point, STRtree, wkb

LEVELS = {"3": "region", "4": "province", "6": "town"}
NAMES = ("name", "alt_name", "official_name", "short_name", "old_name")
# A barangay lies within this many degrees of its neighbours, about 11 km.
NEAR = 0.1


def plain(name):
    letters = unicodedata.normalize("NFD", name.lower()).encode("ascii", "ignore").decode()
    letters = letters.replace("sta.", "santa ").replace("sto.", "santo ")
    return re.sub(r"\b(city|municipality|of|lungsod|bayan|ng)\b|[^a-z]", "", letters)


def names_of(tags):
    return [name for key in NAMES for name in tags.get(key, "").split(";") if name]


def codes(tags):
    """The government's code for a place, new or old, always in the old nine digits."""
    for code in f"{tags.get('old_ref', '')};{tags.get('ref', '')}".split(";"):
        if len(code) == 10 and code[2] == "0":
            code = code[:2] + code[3:]
        if len(code) == 9 and code.isdigit():
            yield code


class Areas:
    def __init__(self):
        self.shapes = defaultdict(list)

    def add_shape(self, tags, shape_wkb):
        self.shapes[LEVELS[tags["admin_level"]]].append((tags["name"], wkb.loads(shape_wkb, hex=True)))

    def inside(self, kind, point):
        found = [self.shapes[kind][i] for i in self.trees[kind].query(point, "intersects")]
        return min(found, key=lambda one: one[1].area)[0] if found else None

    def learn(self, towns, barangays):
        """Takes (lat, lon, tags) of each. Call it once every shape has been added."""
        known = {plain(name) for _, _, tags in towns for name in names_of(tags)}
        # The barangays of Laoag are drawn as if each were a town.
        self.shapes["town"] = [one for one in self.shapes["town"] if plain(one[0]) in known]
        self.trees = {kind: STRtree([shape for _, shape in self.shapes[kind]]) for kind in LEVELS.values()}
        self.province_by_code, self.town_by_code, self.town_by_name = {}, {}, {}
        votes = defaultdict(Counter)
        for lat, lon, tags in towns:
            province = self.inside("province", Point(lon, lat))
            for code in codes(tags):
                votes[code[:4]][province] += 1
        for code, seen in votes.items():
            self.province_by_code[code] = next((name for name, _ in seen.most_common() if name), None)
        self.city_province = {}
        for lat, lon, tags in towns:
            point = Point(lon, lat)
            if not self.inside("province", point) and self.inside("region", point) != "Metro Manila":
                # An independent city is outside its province's border, but people still say
                # "Baguio, Benguet". The old codes kept such cities with their province.
                self.city_province[tags["name"]] = next(
                    filter(None, (self.province_by_code.get(code[:4]) for code in codes(tags))), None)
        for lat, lon, tags in towns:
            province = self.province(Point(lon, lat))
            for code in codes(tags):
                self.town_by_code[code[:6]] = tags["name"]
            for name in names_of(tags):
                self.town_by_name[province, plain(name)] = tags["name"]
        labelled = [(Point(lon, lat), town) for lat, lon, tags in barangays
                    if (town := self.stated(Point(lon, lat), tags))]
        self.neighbours = STRtree([point for point, _ in labelled])
        self.neighbour_towns = [town for _, town in labelled]

    def province(self, point):
        return (self.inside("province", point) or self.city_province.get(self.inside("town", point))
                or self.inside("region", point))

    def stated(self, point, tags):
        """The town that the map's own labels name, for the third of towns that have no border."""
        for key in ("is_in:municipality", "is_in:city", "is_in:town"):
            if town := self.town_by_name.get((self.province(point), plain(tags.get(key, "")))):
                return town
        return next(filter(None, (self.town_by_code.get(code[:6]) for code in codes(tags))), None)

    def neighbouring(self, point):
        """The town of the three nearest barangays, if they agree. Checked against towns that do
        have a border, this is right 24 times in 25. A single neighbour is wrong 1 time in 8."""
        near = sorted(self.neighbours.query(point.buffer(NEAR)),
                      key=lambda i: self.neighbours.geometries[i].distance(point))[:3]
        towns = {self.neighbour_towns[i] for i in near}
        return towns.pop() if len(near) == 3 and len(towns) == 1 else None

    def of(self, lat, lon, tags):
        point = Point(lon, lat)
        province = self.province(point)
        town = self.inside("town", point) or self.stated(point, tags) or self.neighbouring(point)
        # Near the edge of a province the nearest town can be in the other one.
        # A border can be spelled in another way than the town itself, such as "Miagao" and "Miag-ao".
        return {"town": self.town_by_name.get((province, plain(town or ""))), "province": province}
