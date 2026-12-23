import { listings } from "../../src/data/hospitals.ts";
import type { Listing } from "../../src/rules/listings.ts";
import { mappedPlaces } from "../database/listed.ts";
import { markOf, shownTables } from "../database/tables.ts";

/** The file in the build that says which data its pages have. It is public, and gives nothing away. */
export const BUILT_FROM = "built-from.json";
interface BuiltFrom {
  /** True when any listing is made up. */
  sample: boolean;
  /** Of the rows that the database must have too. */
  mark: string;
}

/** Nobody can own this address. The sample uses it for every listing, wherever the file is. */
const isMadeUp = ({ page }: Listing) => page?.startsWith("https://example.com/") ?? false;

/** With the positions that nobody has checked, as `pnpm db:dev` and `pnpm db:local` load them. */
export const tables = shownTables(mappedPlaces(true), listings);

export const builtFrom = (): BuiltFrom => ({
  sample: listings.some(isMadeUp),
  mark: markOf(tables.map(({ rows }) => rows)),
});

/** Why these pages must not go on the site, or null when they may. Reads the database last. */
export function whyNot({ sample, mark }: BuiltFrom, markInDatabase: () => string): string | null {
  if (sample) return "These pages have the made-up listings. Run `pnpm deploy:dev`.";
  if (mark !== markInDatabase())
    return "These pages and the database do not have the same data. Run `pnpm deploy:dev`, which makes both from the same files.";
  return null;
}
