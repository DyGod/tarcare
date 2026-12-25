// Picks the spots people can type from the map and writes data/spots.json.
import { readFileSync, writeFileSync } from "node:fs";
import { TIER } from "../../src/rules/spots.ts";
import { chooseSpots, type MappedSpot } from "./choose.ts";

const [mapPath] = process.argv.slice(2);
if (!mapPath) {
  console.error("Usage: pnpm spots <osm.jsonl>");
  process.exit(1);
}

const mapped = readFileSync(mapPath, "utf8")
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as MappedSpot)
  .filter(({ kind }) => /^(settlement|barangay|landmark)$/.test(kind));
const spots = chooseSpots(mapped);
// One spot on each line, so a change to the map shows as a small change here.
const rows = spots.map(({ name, area, tier, lat, lon, others }) =>
  JSON.stringify([name, area, tier, lat, lon, ...others]),
);
writeFileSync("data/spots.json", `[\n${rows.join(",\n")}\n]\n`);

for (const [name, tier] of Object.entries(TIER))
  console.log(name.padEnd(9), spots.filter((spot) => spot.tier === tier).length);
console.log("All".padEnd(9), spots.length);
