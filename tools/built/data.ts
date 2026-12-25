import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { hospitals, listings } from "../../src/data/hospitals.ts";
import { PICTURES, withoutPicture } from "../../src/data/pictures.ts";
import { site } from "../../src/data/site.ts";
import { townsIn } from "../../src/data/towns.ts";
import type { Hospital } from "../../src/rules/hospital.ts";
import type { Listing } from "../../src/rules/listings.ts";
import type { Town } from "../../src/rules/town.ts";
import { markOf, shownTables } from "../database/tables.ts";
import type { BuiltFrom, Data } from "./why-not.ts";

// Nobody can own this address. The sample uses it for every listing, wherever the file is.
export const isMadeUp = (listings: Listing[]) =>
  listings.some(({ page }) => page?.startsWith("https://example.com/"));

export const markOfPages = (hospitals: Hospital[], towns: Town[]) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        hospitals,
        towns.map(({ province, town, near, center }) => [province, town, near, center]),
      ]),
    )
    .digest("hex");

const PAGES_CODE = ["src", "public", "astro.config.ts"];
export function codeIn(folder: string): string {
  const git = (...words: string[]) =>
    execFileSync("git", words, { cwd: folder, encoding: "utf8", maxBuffer: 2 ** 28 }).trim();
  const changes = git("diff", "HEAD", "--", ...PAGES_CODE);
  const mark = createHash("sha256").update(changes).digest("hex").slice(0, 16);
  return git("rev-parse", "HEAD") + (changes && ` with changes ${mark}`);
}

// From the very objects that the pages show, so that the database is held against the pages themselves.
export const builtFrom = (townList: string): Data => ({
  site: site.name,
  sample: isMadeUp(listings),
  mark: markOf(shownTables(hospitals).map(({ rows }) => rows)),
  pages: markOfPages(hospitals, townsIn(townList)),
  code: codeIn("."),
  townList,
});

export const picturesNow = (): BuiltFrom["pictures"] => ({
  madeUp: PICTURES !== "pictures",
  missing: withoutPicture(hospitals).map(({ id }) => id),
});
