import { readFileSync } from "node:fs";
import type { Point } from "../../src/rules/distance.ts";
import { readPlaceEdits, withEdits, type ListedPlace } from "../../src/rules/listed.ts";

export type MappedPlace = ListedPlace & Point;

export const readData = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8"));

const everyPlace = () =>
  withEdits(readData("places.json") as ListedPlace[], readPlaceEdits(readData("place-edits.json")));

/**
 * The places we can put on the map. A wrong pin could send someone the wrong way, so the likely
 * positions that nobody has checked are added only when asked. Development only.
 */
export function mappedPlaces(unchecked: boolean, places = everyPlace()): MappedPlace[] {
  const usable = new Set(unchecked ? ["sure", "check"] : ["sure"]);
  return places.filter((place): place is MappedPlace => usable.has(place.position));
}

export const sql = (value: string | number | null) =>
  typeof value === "string" ? `'${value.replaceAll("'", "''")}'` : String(value ?? "NULL");
