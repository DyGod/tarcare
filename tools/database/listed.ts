import { readFileSync } from "node:fs";
import { placesOn, type SiteName } from "../../src/data/site.ts";
import { isMapped, type MappedPlace } from "../../src/rules/listed.ts";

export const readData = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8"));

// Those that a site may put on the map.
export const mappedPlaces = (site: SiteName): MappedPlace[] => placesOn(site).filter(isMapped);

export const sql = (value: string | number | null) =>
  typeof value === "string" ? `'${value.replaceAll("'", "''")}'` : String(value ?? "NULL");
