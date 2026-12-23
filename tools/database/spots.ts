import { readableName } from "../../src/rules/names.ts";
import { spotKeys, TIER, type Spot, type Tier } from "../../src/rules/spots.ts";
import { words } from "../../src/rules/words.ts";
import { CALLED } from "./called.ts";
import { mappedPlaces, readData, sql, type ListedPlace } from "./listed.ts";

type SpotRow = [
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
}: Pick<ListedPlace, "town" | "province" | "region">): string {
  const inManila = region.startsWith("NATIONAL") && province !== "PROVINCE OF RIZAL";
  const wider = inManila
    ? "Metro Manila"
    : readableName(province.replace(/PROVINCE( OF)?/, "").trim());
  // An independent city is listed as its own province.
  return [readableName(town), ...(wider.endsWith("City") ? [] : [wider])].join(", ");
}

interface Row extends Spot {
  place: number | null;
  tier: Tier;
  names: string[];
}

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

/** Everything a person can type, most important first. */
export function spotRows(unchecked: boolean): (Row & { areas: string[] })[] {
  const hospitals = mappedPlaces(unchecked).map((place) => {
    const name = readableName(place.name);
    return {
      tier: place.level === 3 ? TIER.known : TIER.other,
      name,
      area: hospitalArea(place),
      kind: "hospital" as const,
      place: place.number,
      lat: place.lat,
      lon: place.lon,
      names: [name, place.osmName ?? name],
    };
  });
  const spots = (readData("spots.json") as SpotRow[]).map(
    ([name, area, tier, lat, lon, ...others]) => ({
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
    .sort((a, b) => a.tier - b.tier);
  const areas = areaNames(rows);
  return rows.map((row) => ({ ...row, areas: areas(row.area) }));
}

const ROWS_AT_ONCE = 200;

/**
 * Makes the table again from nothing, because emptying it would count as writing every row. Its row
 * numbers are the order of importance, so a search can stop at the first matches. The kind can be
 * searched, so that finding only hospitals does not read every spot.
 */
export function spotsSql(unchecked: boolean): string {
  const rows = spotRows(unchecked).map(
    ({ name, area, areas, tier, kind, place, lat, lon, names }, i) =>
      `(${[i + 1, spotKeys(names), spotKeys(areas), name, area, tier, kind, place, lat, lon].map(sql).join(",")})`,
  );
  const inserts = Array.from({ length: Math.ceil(rows.length / ROWS_AT_ONCE) }, (_, i) => {
    const some = rows.slice(i * ROWS_AT_ONCE, (i + 1) * ROWS_AT_ONCE);
    return `INSERT INTO spots (rowid, keys, area_keys, name, area, tier, kind, place, lat, lon) VALUES\n${some.join(",\n")};`;
  });
  return [
    "DROP TABLE IF EXISTS spots;",
    `CREATE VIRTUAL TABLE spots USING fts5(
  keys, area_keys, name UNINDEXED, area UNINDEXED, tier UNINDEXED, kind,
  place UNINDEXED, lat UNINDEXED, lon UNINDEXED,
  detail = column, columnsize = 0
);`,
    ...inserts,
  ].join("\n");
}
