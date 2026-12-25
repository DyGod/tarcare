import { createHash } from "node:crypto";
import { asShown, type MappedPlace } from "../../src/rules/listed.ts";
import type { Listing } from "../../src/rules/listings.ts";
import { areaOf } from "../../src/rules/province.ts";
import { hospitalSpots } from "./spots.ts";

type Cell = string | number | null;

export interface Table {
  name: "places" | "listings" | "spots";
  // The ones that tell two rows apart come first.
  columns: string[];
  keys: number;
  // Which rows are meant, when the table also holds others.
  only?: string;
  rows: Cell[][];
}

// What the pages of the hospitals show too.
export function shownTables(places: MappedPlace[], listings: Listing[]): Table[] {
  const mapped = new Set(places.map(({ number }) => number));
  return [
    {
      name: "places",
      columns: "id name kind level town area phone_show phone_dial lat lon".split(" "),
      keys: 1,
      rows: places.map((place) => {
        const { id, name, kind, level, town, phone } = asShown(place);
        const [show, dial] = [phone?.show ?? null, phone?.dial ?? null];
        return [id, name, kind, level, town, areaOf(place), show, dial, place.lat, place.lon];
      }),
    },
    {
      name: "listings",
      columns: "place hmo source page checked".split(" "),
      keys: 2,
      rows: listings.flatMap(({ place, hmo, source, page, checked }) =>
        mapped.has(place) ? [[place, hmo, source, page, checked]] : [],
      ),
    },
  ];
}

// The same for the same rows, whatever their order, and for no others.
export const markOf = (rows: Cell[][][]) =>
  createHash("sha256")
    .update(JSON.stringify(rows.map((table) => table.map((row) => JSON.stringify(row)).sort())))
    .digest("hex");

// Everything that changes when a place or a listing does. The hospitals among the spots are here
// too, so that a corrected pin or name is never right in one table and wrong in another.
export const tablesOf = (places: MappedPlace[], listings: Listing[]): Table[] => [
  ...shownTables(places, listings),
  { name: "spots", keys: 1, ...hospitalSpots(places) },
];
