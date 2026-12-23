import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { everyPlace } from "../../src/data/places.ts";
import { hospitalFrom } from "../../src/rules/hospital.ts";
import type { ListedPlace } from "../../src/rules/listed.ts";
import type { Listing } from "../../src/rules/listings.ts";
import { mappedPlaces } from "../database/listed.ts";
import { markOf, shownTables } from "../database/tables.ts";

/** The file in the build that says which data its pages have. It is public, and gives nothing away. */
export const BUILT_FROM = "built-from.json";
export interface BuiltFrom {
  /** True when any listing is made up. */
  sample: boolean;
  /** Of the rows that the database must have too. */
  mark: string;
  /** Of everything on the pages. The database has no street, and no place that is not on the map. */
  pages: string;
  /** The commit and what is not in it yet, because other code can show the same data in another way. */
  code: string;
}

/** Nobody can own this address. The sample uses it for every listing, wherever the file is. */
const isMadeUp = ({ page }: Listing) => page?.startsWith("https://example.com/") ?? false;

/** With the positions that nobody has checked, as `pnpm db:dev` and `pnpm db:local` load them. */
export const tablesWith = (listings: Listing[]) => shownTables(mappedPlaces(true), listings);

export const markOfPages = (places: ListedPlace[], listings: Listing[]) =>
  createHash("sha256")
    .update(JSON.stringify(places.map((place) => hospitalFrom(place, listings))))
    .digest("hex");

const PAGES_CODE = ["src", "public", "astro.config.ts"];
export function codeIn(folder: string): string {
  const git = (...words: string[]) =>
    execFileSync("git", words, { cwd: folder, encoding: "utf8", maxBuffer: 2 ** 28 }).trim();
  const changes = git("diff", "HEAD", "--", ...PAGES_CODE);
  const mark = createHash("sha256").update(changes).digest("hex").slice(0, 16);
  return git("rev-parse", "HEAD") + (changes && ` with changes ${mark}`);
}

export const builtFrom = (listings: Listing[]): BuiltFrom => ({
  sample: listings.some(isMadeUp),
  mark: markOf(tablesWith(listings).map(({ rows }) => rows)),
  pages: markOfPages(everyPlace(), listings),
  code: codeIn("."),
});

const AGAIN = "Run `pnpm deploy:dev`, which makes everything from the same files.";

/** Why these pages must not go on the site, or null when they may. Reads the database last. */
export function whyNot(
  { sample, mark, pages, code }: BuiltFrom,
  now: () => BuiltFrom,
  markInDatabase: () => string,
): string | null {
  if (sample) return `These pages have the made-up listings. ${AGAIN}`;
  const wanted = now();
  if (pages !== wanted.pages)
    return `A place or a listing changed after these pages were built. ${AGAIN}`;
  if (code !== wanted.code) return `These pages were built from other code. ${AGAIN}`;
  if (mark !== markInDatabase())
    return `These pages and the database do not have the same data. ${AGAIN}`;
  return null;
}
