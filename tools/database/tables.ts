import type { Listing } from "../../src/rules/listings.ts";
import { readableName } from "../../src/rules/names.ts";
import { phoneOf } from "../../src/rules/phone.ts";
import type { MappedPlace } from "./listed.ts";
import { hospitalSpots } from "./spots.ts";

type Cell = string | number | null;

/** What a table of the database should hold. */
export interface Table {
  name: "places" | "listings" | "spots";
  /** The ones that tell two rows apart come first. */
  columns: string[];
  keys: number;
  /** Which rows are meant, when the table also holds others. */
  only?: string;
  rows: Cell[][];
}

/**
 * Everything that changes when a place or a listing does. The hospitals among the spots are here
 * too, so that a corrected pin or name is never right in one table and wrong in another.
 */
export function tablesOf(places: MappedPlace[], listings: Listing[]): Table[] {
  const mapped = new Set(places.map(({ number }) => number));
  return [
    {
      name: "places",
      columns: "id name kind level town phone_show phone_dial lat lon".split(" "),
      keys: 1,
      rows: places.map(({ number, name, kind, level, town, phone, region, lat, lon }) => {
        const call = phoneOf(phone ?? "", region.startsWith("NATIONAL"));
        return [
          number,
          readableName(name),
          kind,
          level,
          readableName(town),
          call?.show ?? null,
          call?.dial ?? null,
          lat,
          lon,
        ];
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
    { name: "spots", keys: 1, ...hospitalSpots(places) },
  ];
}
