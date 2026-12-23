import { readFileSync } from "node:fs";

export interface ListedPlace {
  number: number;
  name: string;
  kind: "hospital" | "infirmary";
  level: number | null;
  phone: string | null;
  town: string;
  province: string;
  region: string;
  lat: number;
  lon: number;
  osmName: string | null;
  position: "sure" | "check" | "missing" | "no town";
}

export const readData = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8"));

/**
 * The places we can put on the map. A wrong pin could send someone the wrong way, so the likely
 * positions that nobody has checked are added only when asked. Development only.
 */
export function mappedPlaces(unchecked: boolean): ListedPlace[] {
  const usable = new Set(unchecked ? ["sure", "check"] : ["sure"]);
  return (readData("places.json") as ListedPlace[]).filter(({ position }) => usable.has(position));
}

export const sql = (value: string | number | null) =>
  typeof value === "string" ? `'${value.replaceAll("'", "''")}'` : String(value ?? "NULL");
