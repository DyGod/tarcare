import type { ListedPlace } from "../../src/rules/listed.ts";
import type { Listing } from "../../src/rules/listings.ts";
import { sql } from "./listed.ts";
import { tablesOf } from "./tables.ts";

// Fills the places, the listings and the hospitals that people can type. `shown` counts the listings:
// one of a place that is not on the map is left out.
export function seed(places: ListedPlace[], listings: Listing[]): { fill: string; shown: number } {
  const tables = tablesOf(places, listings);
  const fill = tables.flatMap(({ name, columns, only, rows }) => [
    `DELETE FROM ${name}${only ? ` WHERE ${only}` : ""};\n`,
    ...rows.map(
      (row) => `INSERT INTO ${name} (${columns.join(", ")}) VALUES (${row.map(sql).join(", ")});\n`,
    ),
  ]);
  const shown = tables.find(({ name }) => name === "listings")?.rows.length ?? 0;
  return { fill: fill.join(""), shown };
}
