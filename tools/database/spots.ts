import { createHash } from "node:crypto";
import type { MappedPlace } from "../../src/rules/listed.ts";
import { readableName } from "../../src/rules/names.ts";
import { areaOf } from "../../src/rules/province.ts";
import { isSlug, numberIn } from "../../src/rules/address.ts";
import { spotKeys, TIER, type Spot, type Tier } from "../../src/rules/spots.ts";
import { slugOf, words } from "../../src/rules/words.ts";
import { CALLED } from "./called.ts";
import { readData, sql } from "./listed.ts";

type SavedSpot = [
  name: string,
  area: string,
  tier: Tier,
  lat: number,
  lon: number,
  ...others: string[],
];

interface Row extends Omit<Spot, "slug"> {
  // Its row in the database. They are in order of importance.
  id: number;
  place: number | null;
  tier: Tier;
  names: string[];
}
type SpotRow = Row & { areas: string[]; slug: string };

// Every name a spot goes by. "Las Piñas" is also typed as "laspinas".
function allNames({ name, area, tier, names }: Row): string[] {
  const all = [...names, ...(CALLED[`${name}, ${area}`] ?? [])];
  const joined = all.filter((one) => one.includes(" ")).map((one) => one.replaceAll(" ", ""));
  return tier <= TIER.town ? [...all, ...joined] : all;
}

const plain = (name = "") => words(name).join(" ");

// The names of the area too, so that "kapitolyo pasig city" and "cubao qc" are found.
function areaNames(rows: Row[]): (area: string) => string[] {
  const towns = new Map<string, string[]>();
  for (const { tier, area, names } of rows)
    if (tier <= TIER.town)
      for (const name of names) {
        const all = [...names, area];
        towns.set(`${plain(name)}, ${plain(area)}`, all);
        // PhilHealth lists a hospital in "Cebu City" without a province. Only "Cebu" is the province.
        // Of two cities with one name, the more important comes first.
        const alone = plain(name);
        if (tier === TIER.city && alone.endsWith(" CITY") && !towns.has(alone))
          towns.set(alone, all);
      }
  return (area) => {
    // Such as "Ermita, Manila, Metro Manila", and "Lapu-Lapu City (Opon)".
    const parts = area.replace(/ \(.*?\)/g, "").split(", ");
    const all = [area, ...(towns.get(parts.slice(-2).map(plain).join(", ")) ?? [])];
    // People add the word to tell "Quezon Province" from Quezon City.
    return area.endsWith("Metro Manila") ? all : [...all, "Province"];
  };
}

// From the shortest slug that says enough to the one that says all we know. Only a city or a town goes by
// its name alone, and then without "City", as people say it.
function waysToCall({ name, area, tier }: Row): string[] {
  const own = slugOf(name);
  const [town = "", ...wider] = area.split(", ").map(slugOf);
  const alone = tier <= TIER.town ? [own.replace(/-city$/, ""), own] : [];
  return [...new Set([...alone, `${own},${town}`, [own, town, ...wider].join(",")])];
}

// The slug of each spot by its row. When two could have the same one, neither gets it: a link that was
// typed with it then asks which one is meant.
function slugsOf(rows: Row[]): Map<number, string> {
  const slugs = new Map<number, string>();
  const isBig = ({ tier }: Row) => tier <= TIER.town;
  // A barangay never makes the slug of a city longer.
  for (const some of [rows.filter(isBig), rows.filter((row) => !isBig(row))]) {
    const taken = new Set(slugs.values());
    const all = some.map((row) => ({ id: row.id, ways: waysToCall(row) }));
    const same = Map.groupBy(
      all.flatMap(({ ways }) => ways),
      (slug) => slug,
    );
    // Digits alone are the number of a hospital, and "here" is the person.
    const isFree = (slug: string) =>
      same.get(slug)?.length === 1 && !taken.has(slug) && isSlug(slug) && numberIn(slug) === null;
    // The map can have the same name twice in one town, as "Banga I" and "Banga Ⅰ".
    const twins = new Map<string, number>();
    for (const { id, ways } of all) {
      const free = ways.find(isFree);
      const longest = ways.at(-1) ?? "";
      const count = (twins.get(longest) ?? 0) + 1;
      if (!free) twins.set(longest, count);
      slugs.set(id, free ?? `${longest},${count}`);
    }
  }
  return slugs;
}

// More than any number a place has.
const HOSPITALS = 10_000;
// More than all the spots of one tier.
const ONE_TIER = 100_000;

export function spotRows(places: MappedPlace[]): SpotRow[] {
  const hospitals = places.map((place) => {
    const name = readableName(place.name);
    const tier = place.level === 3 ? TIER.known : TIER.other;
    return {
      // Its row stays the same whatever happens to the others, so that one can be changed alone.
      id: tier * ONE_TIER + place.number,
      tier,
      name,
      area: areaOf(place),
      kind: "hospital" as const,
      place: place.number,
      lat: place.lat,
      lon: place.lon,
      names: [name, place.osmName ?? name],
    };
  });
  const spots = (readData("spots.json") as SavedSpot[]).map(
    ([name, area, tier, lat, lon, ...others], i) => ({
      id: tier * ONE_TIER + HOSPITALS + i,
      tier,
      name,
      area,
      kind: "place" as const,
      place: null,
      lat,
      lon,
      names: [name, ...others],
    }),
  );
  // PhilHealth lists a hospital twice when it has two buildings under one name.
  const once = Map.groupBy(hospitals, ({ name, area }) => `${name}, ${area}`);
  const rows = [...[...once.values()].flatMap(([first]) => first ?? []), ...spots]
    .map((row) => ({ ...row, names: allNames(row) }))
    .sort((a, b) => a.id - b.id);
  const areas = areaNames(rows);
  const slugs = slugsOf(spots);
  return rows.map((row) => ({
    ...row,
    areas: areas(row.area),
    slug: slugs.get(row.id) ?? String(row.place),
  }));
}

const COLUMNS = "rowid keys area_keys name area slug tier kind place lat lon".split(" ");
const cells = ({ id, names, areas, name, area, slug, tier, kind, place, lat, lon }: SpotRow) => [
  id,
  spotKeys(names),
  spotKeys(areas),
  name,
  area,
  slug,
  tier,
  kind,
  place,
  lat,
  lon,
];

// The hospitals among the spots. They change with the places, and the other spots with the map.
export const hospitalSpots = (places: MappedPlace[]) => ({
  columns: COLUMNS,
  only: "spots MATCH 'kind : hospital'",
  rows: spotRows(places)
    .filter(({ kind }) => kind === "hospital")
    .map(cells),
});

const ROWS_AT_ONCE = 200;

// Makes the table again from nothing, because emptying it would count as writing every row. A search
// can stop at the first matches, because the rows are in order of importance. The kind can be
// searched, so that finding only hospitals does not read every spot.
export function mapSpots(): { version: string; fill: string } {
  const rows = spotRows([]).map((row) => `(${cells(row).map(sql).join(",")})`);
  const inserts = Array.from({ length: Math.ceil(rows.length / ROWS_AT_ONCE) }, (_, i) => {
    const some = rows.slice(i * ROWS_AT_ONCE, (i + 1) * ROWS_AT_ONCE);
    return `INSERT INTO spots (${COLUMNS.join(", ")}) VALUES\n${some.join(",\n")};`;
  });
  const fill = [
    "DROP TABLE IF EXISTS spots;",
    `CREATE VIRTUAL TABLE spots USING fts5(
  keys, area_keys, name UNINDEXED, area UNINDEXED, slug UNINDEXED, tier UNINDEXED, kind,
  place UNINDEXED, lat UNINDEXED, lon UNINDEXED,
  detail = column, columnsize = 0
);`,
    ...inserts,
  ].join("\n");
  return { version: createHash("sha256").update(fill).digest("hex"), fill };
}
