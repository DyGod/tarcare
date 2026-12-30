import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { withoutPicture } from "../../src/data/pictures.ts";
import { markOfPages, type Shown } from "../../src/data/shown.ts";
import type { Listing } from "../../src/rules/listings.ts";
import { markOf, shownTables } from "../database/tables.ts";
import type { BuiltFrom, Data } from "./why-not.ts";

// Nobody can own this address. The sample uses it for every listing, wherever the file is.
export const isMadeUp = (listings: Listing[]) =>
  listings.some(({ page }) => page?.startsWith("https://example.com/"));

const PAGES_CODE = ["src", "public", "astro.config.ts"];
export function codeIn(folder: string): string {
  const git = (...words: string[]) =>
    execFileSync("git", words, { cwd: folder, encoding: "utf8", maxBuffer: 2 ** 28 }).trim();
  const changes = git("diff", "HEAD", "--", ...PAGES_CODE);
  const mark = createHash("sha256").update(changes).digest("hex").slice(0, 16);
  return git("rev-parse", "HEAD") + (changes && ` with changes ${mark}`);
}

// From the very objects that the pages show, so that the database is held against the pages themselves.
export const builtFrom = (shown: Shown, townList: string): Data => ({
  site: shown.site,
  sample: isMadeUp(shown.listings),
  mark: markOf(shownTables(shown.hospitals).map(({ rows }) => rows)),
  pages: markOfPages(shown),
  code: codeIn("."),
  townList,
});

export const picturesIn = (folder: string, { hospitals }: Shown): BuiltFrom["pictures"] => ({
  madeUp: folder !== "pictures",
  missing: withoutPicture(hospitals, folder).map(({ id }) => id),
});
