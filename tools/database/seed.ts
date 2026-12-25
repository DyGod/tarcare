// Prints SQL that fills the places and the listings. `pnpm db:local` and `pnpm db:dev` run it.
// Usage: node tools/database/seed.ts [--unchecked] <file of listings>
// With --unchecked it adds the likely map positions that nobody has checked. Development only.
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { readListings } from "../../src/rules/listings.ts";
import { readableName } from "../../src/rules/names.ts";
import { phoneOf } from "../../src/rules/phone.ts";
import { mappedPlaces, sql } from "./listed.ts";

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

const insert = (table: string, row: (string | number | null)[]) => {
  console.log(`INSERT INTO ${table} VALUES (${row.map(sql).join(", ")});`);
};

const places = mappedPlaces(values.unchecked);
console.log("DELETE FROM places;");
for (const place of places) {
  const phone = phoneOf(place.phone ?? "", place.region.startsWith("NATIONAL"));
  insert("places", [
    place.number,
    readableName(place.name),
    place.kind,
    place.level,
    readableName(place.town),
    phone?.show ?? null,
    phone?.dial ?? null,
    place.lat,
    place.lon,
  ]);
}

const mapped = new Set(places.map(({ number }) => number));
const listings = readListings(JSON.parse(readFileSync(file, "utf8")));
const shown = listings.filter(({ place }) => mapped.has(place));
console.log("DELETE FROM listings;");
for (const { place, hmo, source, page, checked } of shown)
  insert("listings", [place, hmo, source, page, checked]);
// The SQL goes to a file, so this goes to the terminal.
console.error(
  `${shown.length} listings. Left out ${listings.length - shown.length} for places we cannot map.`,
);
