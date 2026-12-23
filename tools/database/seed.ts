// Prints SQL that fills the places table from data/places.json. `pnpm db:local` runs it.
import { readFileSync } from "node:fs";
import { readableName } from "../../src/rules/names.ts";
import { phoneOf } from "../../src/rules/phone.ts";

interface ListedPlace {
  number: number;
  name: string;
  kind: "hospital" | "infirmary";
  level: number | null;
  phone: string | null;
  town: string;
  region: string;
  lat: number | null;
  lon: number | null;
  position: "sure" | "check" | "missing" | "no town";
}

const file = new URL("../../data/places.json", import.meta.url);
const places = JSON.parse(readFileSync(file, "utf8")) as ListedPlace[];
const sql = (value: string | number | null) =>
  typeof value === "string" ? `'${value.replaceAll("'", "''")}'` : String(value ?? "NULL");

console.log("DELETE FROM places;");
for (const place of places) {
  // A wrong pin could send someone the wrong way, so the rest wait for a person to check them.
  if (place.position !== "sure") continue;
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
