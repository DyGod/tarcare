import { createHash } from "node:crypto";
import { hospitalFrom, type Hospital } from "../../src/rules/hospital.ts";
import { isMapped, type ListedPlace } from "../../src/rules/listed.ts";
import type { Listing } from "../../src/rules/listings.ts";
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

// What the pages of the hospitals show too. It comes from the same objects as those pages, so that a
// database with other positions or listings than the pages never has the same mark.
export function shownTables(hospitals: Hospital[]): Table[] {
  const mapped = hospitals.flatMap(({ at, ...hospital }) => (at ? [{ ...hospital, ...at }] : []));
  return [
    {
      name: "places",
      columns: "id name kind level town area phone_show phone_dial lat lon".split(" "),
      keys: 1,
      rows: mapped.map(({ id, name, kind, level, town, area, phone, lat, lon }) => {
        const [show, dial] = [phone?.show ?? null, phone?.dial ?? null];
        return [id, name, kind, level, town, area, show, dial, lat, lon];
      }),
    },
    {
      name: "listings",
      columns: "place hmo source page checked".split(" "),
      keys: 2,
      rows: mapped.flatMap(({ listings }) =>
        listings.map(({ place, hmo, source, page, checked }) => [
          place,
          hmo,
          source,
          page,
          checked,
        ]),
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
// too, so that a corrected pin or name is never right in one table and wrong in another. The places are
// those of placesOn(), as the site may show them.
export const tablesOf = (places: ListedPlace[], listings: Listing[]): Table[] => [
  ...shownTables(places.map((place) => hospitalFrom(place, listings))),
  { name: "spots", keys: 1, ...hospitalSpots(places.filter(isMapped)) },
];
