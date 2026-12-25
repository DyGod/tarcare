import { isCovered } from "../../src/rules/area.ts";
import { distanceKm, type Point } from "../../src/rules/distance.ts";
import { TIER, type Tier } from "../../src/rules/spots.ts";
import { words } from "../../src/rules/words.ts";

/** A settlement, barangay or landmark as extract.py writes it. */
export interface MappedSpot extends Point {
  id: string;
  kind: "settlement" | "barangay" | "landmark";
  /** How far it reaches. 0 when it is mapped as a point. */
  metres: number;
  in: { town: string | null; province: string | null };
  /** The government's codes for it. A place that moved to another city has the old one too. */
  codes: string[];
  tags: Record<string, string>;
}

export interface ChosenSpot extends Point {
  name: string;
  area: string;
  tier: Tier;
  others: string[];
}

/** What a landmark must be called to be worth finding. The rest are shops, chapels and offices. */
const NAMED: [key: string, value: RegExp, name: RegExp][] = [
  ["shop", /^mall$/, /./],
  ["shop", /^department_store$/, /\b(mall|gaisano|robinsons|landmark)\b/i],
  ["aeroway", /./, /airport/i],
  ["amenity", /^(university|college|ferry_terminal)$/, /./],
  ["amenity", /^fountain$/, /fuente|rotonda|circle/i],
  ["amenity", /^place_of_worship$/, /cathedral|basilica|shrine|parish/i],
  ["amenity", /^marketplace$/, /market|palengke|pamilihan|talipapa|bagsakan/i],
  ["amenity", /^townhall$/, /(city|town|municipal|provincial) (hall|building)|capitol|munisipyo/i],
  [
    "amenity",
    /^bus_station$/,
    /^(?!.*(jeep|\buv\b|\bfx\b|\bvans?\b|tricycle|multicab)).*(terminal|station)/i,
  ],
  ["leisure", /^stadium$/, /./],
  ["leisure", /^park$/, /plaza|liwasan/i],
  ["memorial", /^obelisk$/, /./],
  ["place", /^square$/, /./],
  ["tourism", /^(theme_park|zoo)$/, /./],
];
/** Big enough that people nearby use it to say where they are. */
const BIG_PARK_METRES = 150;
const BIG_COMPLEX_METRES = 300;

function landmarkTier({ metres, tags }: MappedSpot): Tier | null {
  const { name = "" } = tags;
  if (/barangay|\bbrgy\b/i.test(name)) return null;
  if (tags.railway) return TIER.known;
  // Schools are many, so only those with an article are kept, and not above a barangay.
  if (tags.amenity === "school") return tags.wikidata ? TIER.other : null;
  // A shop's article is about its brand.
  if ((tags.wikidata ?? tags.wikipedia) && tags.shop !== "department_store") return TIER.known;
  const named = NAMED.some(([key, value, call]) => value.test(tags[key] ?? "") && call.test(name));
  const big =
    (tags.leisure === "park" && metres >= BIG_PARK_METRES) ||
    (/^(commercial|retail)$/.test(tags.landuse ?? "") && metres >= BIG_COMPLEX_METRES);
  return named || big ? TIER.other : null;
}

function tierOf(spot: MappedSpot): Tier | null {
  const { place = "", admin_level: level = "", wikidata } = spot.tags;
  if (!spot.in.province) return null;
  if (spot.kind === "settlement") {
    if (place === "city") return TIER.city;
    if (place === "town" && (level === "6" || !level)) return TIER.town;
  }
  if (!isCovered(spot)) return null;
  if (spot.kind === "landmark") return landmarkTier(spot);
  if (level === "10" && place !== "town") return TIER.barangay;
  // Levels 11 and 12 are the parts of a barangay, such as "Purok 2".
  if (Number(level) > 10) return null;
  return /^(town|suburb)$/.test(place) || level === "8" || wikidata ? TIER.known : TIER.other;
}

/** A station is mapped as "Cubao", which would look like the district. */
function shownName({ tags }: MappedSpot): string {
  const { name = "", railway, amenity } = tags;
  if (railway && !/station|terminal|PITX/i.test(name)) return `${name} Station`;
  if (amenity === "ferry_terminal" && !/ferry|port|pier|wharf|terminal|pantalan/i.test(name))
    return `${name} Ferry Terminal`;
  return name;
}

/** The same whatever the order, and with or without words like "Barangay". */
const sense = (name: string) =>
  words(name)
    .filter((word) => !/^(OF|NG|BARANGAY|BRGY|MUNICIPALITY)$/.test(word))
    .sort()
    .join(" ");

function otherNames(name: string, tier: Tier, all: MappedSpot[]): string[] {
  const named = all
    .flatMap(({ tags }) => [
      tags.alt_name,
      tags.short_name,
      tags.official_name,
      // An old name of a barangay is mostly the name of somewhere else by now.
      tier < TIER.barangay ? tags.old_name : undefined,
    ])
    .flatMap((names) => names?.split(";") ?? []);
  // People say "Imus City" and "Iloilo" where the map says "Imus" and "Iloilo City".
  if (tier === TIER.city)
    named.unshift(name.endsWith(" City") ? name.slice(0, -" City".length) : `${name} City`);
  // People name the train first, as in "LRT Cubao", and often mix the two up.
  if (all.some(({ tags, in: { province } }) => tags.railway && province === "Metro Manila"))
    named.push(
      ...[name.replace(/ Station$/, ""), ...named]
        .filter((one) => !/\b[LM]RT\b/.test(one))
        .flatMap((one) => [`LRT ${one}`, `MRT ${one}`]),
    );
  const seen = new Set([sense(name)]);
  return named
    .map((other) => other.trim())
    .filter((other) => {
      const key = sense(other);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

type Usable = { spot: MappedSpot; tier: Tier; name: string };

const isPoint = ({ spot }: Usable) => spot.id.startsWith("n");
const areaOf = ({ spot, tier }: Usable) =>
  [tier > TIER.town && spot.in.town, spot.in.province].filter(Boolean).join(", ");

/**
 * The middle of a barangay's border can be in the next city, such as that of Fort Bonifacio, so the
 * area is that of its point. The government's code shows which border and point belong together.
 */
function areas(usable: Usable[]): (one: Usable) => string {
  const keys = ({ spot, name, tier }: Usable) =>
    tier === TIER.barangay ? spot.codes.map((code) => `${sense(name)} ${code}`) : [];
  const byCode = new Map(
    usable.filter(isPoint).flatMap((one) => keys(one).map((key) => [key, areaOf(one)])),
  );
  return (one) =>
    (isPoint(one)
      ? undefined
      : keys(one)
          .map((key) => byCode.get(key))
          .find(Boolean)) ?? areaOf(one);
}

const SAME_SPOT_KM = 2;
const people = ({ tags }: MappedSpot) => Number(tags.population ?? 0) || 0;

type Chosen = ChosenSpot & { weight: number; isLandmark: boolean };
const SAME_LANDMARK_KM = 0.5;

/** A mall and its grounds are mapped apart, each with a name the other one also has. */
function mergeLandmarks(chosen: Chosen[]): Chosen[] {
  const kept: Chosen[] = [];
  const byName = new Map<string, Chosen[]>();
  for (const one of chosen) {
    const names = one.isLandmark ? [one.name, ...one.others].map(sense) : [];
    const same = names
      .flatMap((name) => byName.get(name) ?? [])
      .find((other) => other.area === one.area && distanceKm(other, one) <= SAME_LANDMARK_KM);
    const into = same ?? one;
    if (same) {
      const known = new Set([same.name, ...same.others].map(sense));
      same.others.push(...[one.name, ...one.others].filter((name) => !known.has(sense(name))));
    } else kept.push(one);
    for (const name of names) byName.set(name, [...(byName.get(name) ?? []), into]);
  }
  return kept;
}

/** Picks what people would type, most important first, and keeps each spot once. */
export function chooseSpots(mapped: MappedSpot[]): ChosenSpot[] {
  const usable = mapped.flatMap((spot) => {
    const tier = tierOf(spot);
    return tier ? [{ spot, tier, name: shownName(spot) }] : [];
  });
  const area = areas(usable);
  const alike = Map.groupBy(usable, (one) => `${words(one.name).join(" ")} | ${area(one)}`);
  const chosen = [...alike.values()]
    .flatMap((group) => {
      const [best, ...rest] = group.sort(
        (a, b) => a.tier - b.tier || Number(isPoint(b)) - Number(isPoint(a)),
      );
      if (!best) return [];
      const { spot, tier, name } = best;
      const twin = rest.some(
        (other) => other.tier === tier && distanceKm(spot, other.spot) > SAME_SPOT_KM,
      );
      // A town has each of its barangays once, so there the first is right. Not so for the rest.
      if (twin && (tier === TIER.other || (tier === TIER.barangay && !spot.in.town))) return [];
      const near = group.filter((other) => distanceKm(spot, other.spot) <= SAME_SPOT_KM);
      return {
        name,
        area: area(best),
        tier,
        lat: spot.lat,
        lon: spot.lon,
        others: otherNames(
          name,
          tier,
          near.map((other) => other.spot),
        ),
        isLandmark: spot.kind === "landmark",
        weight: Math.max(...near.map((other) => people(other.spot) || other.spot.metres)),
      };
    })
    .sort(
      (a, b) =>
        a.tier - b.tier || Number(isCovered(b)) - Number(isCovered(a)) || b.weight - a.weight,
    );
  return mergeLandmarks(chosen).map(({ weight: _, isLandmark: __, ...spot }) => spot);
}
