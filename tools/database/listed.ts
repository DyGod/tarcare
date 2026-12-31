import { readFileSync } from "node:fs";
import { everyPlace } from "../../src/data/places.ts";
import { placesOn, type SiteName } from "../../src/data/site.ts";
import { isMapped, type MappedPlace } from "../../src/rules/listed.ts";

export const readData = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8"));

export const mappedPlaces = (site: SiteName): MappedPlace[] =>
  placesOn(site, everyPlace()).filter(isMapped);

export const sql = (value: string | number | null) =>
  typeof value === "string" ? `'${value.replaceAll("'", "''")}'` : String(value ?? "NULL");
