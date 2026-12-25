import { readFileSync } from "node:fs";
import { everyPlace } from "../../src/data/places.ts";
import { isMapped, type MappedPlace } from "../../src/rules/listed.ts";

export const readData = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8"));

export const mappedPlaces = (unchecked: boolean, places = everyPlace()): MappedPlace[] =>
  places.filter((place) => isMapped(place, unchecked));

export const sql = (value: string | number | null) =>
  typeof value === "string" ? `'${value.replaceAll("'", "''")}'` : String(value ?? "NULL");

export const insertInto = (table: string, columns: string[], row: (string | number | null)[]) =>
  `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${row.map(sql).join(", ")});`;
