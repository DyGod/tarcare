import { readFileSync, writeFileSync } from "node:fs";
import { listedPlaces } from "../../src/data/places.ts";
import type { Point } from "../../src/rules/distance.ts";
import { matcher, settleClaims, type MappedPlace } from "./match.ts";
import { keepNumbers, lineOf, readDecisions } from "./numbers.ts";
import { readHospitalTable, type ListedPlace, type Word } from "./philhealth.ts";
import { townFinder } from "./towns.ts";

interface MapRecord extends Point {
  id: string;
  kind: "health" | "boundary" | "settlement";
  tags: Record<string, string>;
}

const [tablePath, mapPath] = process.argv.slice(2);
if (!tablePath || !mapPath) {
  console.error("Usage: pnpm places <philhealth.tsv> <osm.jsonl>");
  process.exit(1);
}

const COVERED_REGION =
  /^(CORDILLERA|NATIONAL CAPITAL|REGION (I|II|III|IV-A|IV-B|V|VI|IX|X|XI|XII)$)/;
// Of regions that we cover only in part. Those of Bangsamoro lie between two regions that we cover,
// and for 167 barangays there the nearest hospital is one of them.
const COVERED_PROVINCE = new Set([
  ...["CEBU PROVINCE", "CEBU CITY", "LAPU-LAPU CITY", "MANDAUE CITY", "NEGROS ORIENTAL"],
  ...["COTABATO CITY", "LANAO DEL SUR", "MAGUINDANAO DEL NORTE", "MAGUINDANAO DEL SUR"],
]);
// tools/places/outline.py has the same areas, for where people can search.
const covered = (place: ListedPlace) =>
  COVERED_REGION.test(place.region) || COVERED_PROVINCE.has(place.province);

function readTable(path: string): Word[] {
  const [, ...lines] = readFileSync(path, "utf8").trimEnd().split("\n");
  return lines.flatMap((line) => {
    const [level, page, , , , , left, top, , , , text] = line.split("\t");
    return level === "5" && text
      ? [{ page: Number(page), top: Number(top), left: Number(left), text }]
      : [];
  });
}

const map: MapRecord[] = readFileSync(mapPath, "utf8")
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as MapRecord);

const namesOf = (tags: Record<string, string>) =>
  [tags.name, tags.alt_name, tags.official_name, tags.old_name, tags.short_name]
    .filter((name) => name !== undefined)
    .flatMap((name) => name.split(";"));

const boundaries = (level: string) =>
  map.filter(({ kind, tags }) => kind === "boundary" && tags.admin_level === level);
const townOf = townFinder({
  provinces: boundaries("4").map((at) => ({ ...at, names: namesOf(at.tags) })),
  towns: [
    ...map.filter(
      ({ kind, tags }) =>
        kind === "settlement" && /^(city|town|municipality)$/.test(tags.place ?? ""),
    ),
    ...boundaries("6"),
  ].map((at) => ({ ...at, names: namesOf(at.tags) })),
});

const mapped: MappedPlace[] = map
  .filter(({ kind }) => kind === "health")
  .map(({ id, lat, lon, tags }) => ({
    id,
    lat,
    lon,
    names: namesOf(tags),
    hospital: tags.amenity === "hospital" || tags.healthcare === "hospital",
  }));

const find = matcher(mapped);
const {
  places: listed,
  fresh,
  lost,
  found,
} = keepNumbers(
  readHospitalTable(readTable(tablePath)).filter(covered),
  listedPlaces,
  readDecisions(JSON.parse(readFileSync("data/place-numbers.json", "utf8"))),
);
for (const place of fresh) console.log(`New: ${lineOf(place)}`);
if (lost.length) {
  for (const place of lost) console.error(`Not in the new list: ${place.number} ${lineOf(place)}`);
  console.error(
    "Nothing was written. Say in data/place-numbers.json what became of each one. data/README.md says how.",
  );
  process.exit(1);
}
const townPoints = listed.map((place) => townOf(place.town, place.province));
const matches = settleClaims(
  listed.map((place, i) => {
    const town = townPoints[i];
    return town ? find(place.name, town, place.kind) : null;
  }),
);
const places = listed.map((place, i) => {
  const match = matches[i];
  return {
    ...place,
    lat: match?.place.lat ?? null,
    lon: match?.place.lon ?? null,
    osm: match?.place.id ?? null,
    osmName: match?.place.names[0] ?? null,
    score: match ? Number(match.score.toFixed(2)) : null,
    position: match?.trust ?? (townPoints[i] ? "missing" : "no town"),
  };
});

writeFileSync("data/places.json", JSON.stringify(places, null, 1) + "\n");
if (found.length)
  console.log(
    `PhilHealth lists these now. Take them out of data/other-places.json: ${found.join(", ")}`,
  );

const share = (list: typeof places) => {
  const count = (position: string) => list.filter((place) => place.position === position).length;
  const percent = Math.round((100 * count("sure")) / list.length);
  return `${list.length} places, ${count("sure")} sure (${percent}%), ${count("check")} to check, ${count("missing")} missing, ${count("no town")} without a town`;
};
console.log("All:        ", share(places));
console.log("Hospitals:  ", share(places.filter((place) => place.kind === "hospital")));
console.log("Level 2, 3: ", share(places.filter((place) => (place.level ?? 0) >= 2)));
console.log("Infirmaries:", share(places.filter((place) => place.kind === "infirmary")));

const inMainCity = (place: ListedPlace) =>
  /^(CEBU|DAVAO) CITY$/.test(place.province) ||
  (place.region.startsWith("NATIONAL") && place.province !== "PROVINCE OF RIZAL");
console.log(
  "Launch set: ",
  share(places.filter((place) => (place.level ?? 0) >= 2 && inMainCity(place))),
);
