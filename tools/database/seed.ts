// Prints SQL that fills the places, the listings and the hospitals that people can type.
// `pnpm db:local` and `pnpm db:dev` run it, after load-spots.ts.
// Usage: node tools/database/seed.ts [--unchecked] <file of listings>
// With --unchecked it adds the likely map positions that nobody has checked. Development only.
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { readListings } from "../../src/rules/listings.ts";
import { mappedPlaces, sql } from "./listed.ts";
import { tablesOf } from "./tables.ts";

const { values, positionals } = parseArgs({
  options: { unchecked: { type: "boolean", default: false } },
  allowPositionals: true,
});
const [file] = positionals;
if (!file || !existsSync(file)) {
  console.error(
    `There is no file of listings at "${file ?? ""}". The real ones are private: run \`pnpm listings\` in admin/ to make them. The made-up ones are in data/sample-listings.json.`,
  );
  process.exit(1);
}

const listings = readListings(JSON.parse(readFileSync(file, "utf8")));
let shown = 0;
for (const { name, columns, only, rows } of tablesOf(mappedPlaces(values.unchecked), listings)) {
  console.log(`DELETE FROM ${name}${only ? ` WHERE ${only}` : ""};`);
  for (const row of rows)
    console.log(`INSERT INTO ${name} (${columns.join(", ")}) VALUES (${row.map(sql).join(", ")});`);
  if (name === "listings") shown = rows.length;
}
// The SQL goes to a file, so this goes to the terminal.
console.error(`${shown} listings. Left out ${listings.length - shown} for places we cannot map.`);
