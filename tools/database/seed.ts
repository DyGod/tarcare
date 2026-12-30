import type { Shown } from "../../src/data/shown.ts";
import { sql } from "./listed.ts";
import { mapSpots, SPOTS_VERSION } from "./spots.ts";
import { tablesOf } from "./tables.ts";
import type { Database } from "./wrangler.ts";

// Fills the places, the listings and the hospitals that people can type. `listings` counts them: one of a
// place that is not on the map is left out.
export function seed(shown: Shown): { fill: string; listings: number } {
  const tables = tablesOf(shown);
  const fill = tables.flatMap(({ name, columns, only, rows }) => [
    `DELETE FROM ${name}${only ? ` WHERE ${only}` : ""};\n`,
    ...rows.map(
      (row) => `INSERT INTO ${name} (${columns.join(", ")}) VALUES (${row.map(sql).join(", ")});\n`,
    ),
  ]);
  const listings = tables.find(({ name }) => name === "listings")?.rows.length ?? 0;
  return { fill: fill.join(""), listings };
}

// Makes a database that has our migrations hold what its site shows. The spots from the map are written
// only when it has another version of them, because that uses a third of the free plan's daily row
// writes, and each deploy runs this.
export async function fillWith(shown: Shown, database: Database) {
  // Both are made first, so that data we cannot read stops it before anything changes.
  const spots = mapSpots();
  const { fill, listings } = seed(shown);
  const [loaded] = await database.read(SPOTS_VERSION);
  const isNew = loaded?.[0]?.version !== spots.version;
  if (isNew) await database.write(spots.fill);
  // After the spots, because loading those takes the hospitals out.
  await database.write(fill);
  return { hasNewSpots: isNew, listings };
}
