import { createHash } from "node:crypto";
import { readableName } from "../../src/rules/names.ts";
import { spotKeys, TIER, type Spot, type Tier } from "../../src/rules/spots.ts";
import { words } from "../../src/rules/words.ts";
import { CALLED } from "./called.ts";
import { readData, sql, type MappedPlace } from "./listed.ts";

type SavedSpot = [
  name: string,
  area: string,
  tier: Tier,
  lat: number,
  lon: number,
  ...others: string[],
];

export function hospitalArea({
  town,
  province,
  region,
}: Pick<MappedPlace, "town" | "province" | "region">): string {
  const inManila = region.startsWith("NATIONAL") && province !== "PROVINCE OF RIZAL";
  const wider = inManila
    ? "Metro Manila"
    : readableName(province.replace(/PROVINCE( OF)?/, "").trim());
  // An independent city is listed as its own province.
  return [readableName(town), ...(wider.endsWith("City") ? [] : [wider])].join(", ");
}

interface Row extends Spot {
  /** Its row in the database. They are in order of importance. */
  id: number;
  place: number | null;
  tier: Tier;
  names: string[];
}
type SpotRow = Row & { areas: string[] };

/** Every name a spot goes by. "Las Piñas" is also typed as "laspinas". */
function allNames({ name, area, tier, names }: Row): string[] {
  const all = [...names, ...(CALLED[`${name}, ${area}`] ?? [])];
  const joined = all.filter((one) => one.includes(" ")).map((one) => one.replaceAll(" ", ""));
  return tier <= TIER.town ? [...all, ...joined] : all;
}

const plain = (name = "") => words(name).join(" ");

/** The names of the area too, so that "kapitolyo pasig city" and "cubao qc" are found. */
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

/** More than any number a place has. */
const HOSPITALS = 10_000;
/** More than all the spots of one tier. */
const ONE_TIER = 100_000;

/** Everything a person can type, most important first. */
export function spotRows(places: MappedPlace[]): SpotRow[] {
  const hospitals = places.map((place) => {
    const name = readableName(place.name);
    const tier = place.level === 3 ? TIER.known : TIER.other;
    return {
      // Its row stays the same whatever happens to the others, so that one can be changed alone.
      id: tier * ONE_TIER + place.number,
      tier,
      name,
      area: hospitalArea(place),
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
  return rows.map((row) => ({ ...row, areas: areas(row.area) }));
}

const COLUMNS = "rowid keys area_keys name area tier kind place lat lon".split(" ");
const cells = ({ id, names, areas, name, area, tier, kind, place, lat, lon }: SpotRow) => [
  id,
  spotKeys(names),
  spotKeys(areas),
  name,
  area,
  tier,
  kind,
  place,
  lat,
  lon,
];

/** The hospitals among the spots. They change with the places, and the other spots with the map. */
export const hospitalSpots = (places: MappedPlace[]) => ({
  columns: COLUMNS,
  only: "spots MATCH 'kind : hospital'",
  rows: spotRows(places)
    .filter(({ kind }) => kind === "hospital")
    .map(cells),
});

const ROWS_AT_ONCE = 200;

/**
 * Makes the table again from nothing, because emptying it would count as writing every row. A search
 * can stop at the first matches, because the rows are in order of importance. The kind can be
 * searched, so that finding only hospitals does not read every spot.
 */
export function mapSpots(): { version: string; fill: string } {
  const rows = spotRows([]).map((row) => `(${cells(row).map(sql).join(",")})`);
  const inserts = Array.from({ length: Math.ceil(rows.length / ROWS_AT_ONCE) }, (_, i) => {
    const some = rows.slice(i * ROWS_AT_ONCE, (i + 1) * ROWS_AT_ONCE);
    return `INSERT INTO spots (${COLUMNS.join(", ")}) VALUES\n${some.join(",\n")};`;
  });
  const fill = [
    "DROP TABLE IF EXISTS spots;",
    `CREATE VIRTUAL TABLE spots USING fts5(
  keys, area_keys, name UNINDEXED, area UNINDEXED, tier UNINDEXED, kind,
  place UNINDEXED, lat UNINDEXED, lon UNINDEXED,
  detail = column, columnsize = 0
);`,
    ...inserts,
  ].join("\n");
  return { version: createHash("sha256").update(fill).digest("hex"), fill };
}
