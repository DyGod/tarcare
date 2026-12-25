// Prints SQL that fills the places table from data/places.json. `pnpm db:local` runs it.
// With --unchecked it adds the likely map positions that nobody has checked. Development only.
import { readableName } from "../../src/rules/names.ts";
import { phoneOf } from "../../src/rules/phone.ts";
import { mappedPlaces, sql } from "./listed.ts";

console.log("DELETE FROM places;");
for (const place of mappedPlaces(process.argv.includes("--unchecked"))) {
  const phone = phoneOf(place.phone ?? "", place.region.startsWith("NATIONAL"));
  const row = [
    place.number,
    readableName(place.name),
    place.kind,
    place.level,
    readableName(place.town),
    phone?.show ?? null,
    phone?.dial ?? null,
    place.lat,
    place.lon,
  ];
  console.log(`INSERT INTO places VALUES (${row.map(sql).join(", ")});`);
}
