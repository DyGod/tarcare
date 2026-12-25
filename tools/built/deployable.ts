// Stops a deploy of pages that do not have the data of our files and of the database they go with.
// Wrangler runs it before every deploy, also one that someone types by hand. See "build" in
// wrangler.jsonc.
// Usage: node tools/built/deployable.ts <how wrangler reaches the database>
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { listingsIn } from "../../src/data/hospitals.ts";
import { TOWN_LIST } from "../../src/data/towns.ts";
import { markOf } from "../database/tables.ts";
import { BUILT_FROM, builtFrom, tablesWith, whyNot, type BuiltFrom } from "./data.ts";

type Row = Record<string, string | number | null>;

const realListings = () => listingsIn("admin/data/listings.json");

function markInDatabase() {
  const tables = tablesWith(realListings());
  const selects = tables.map(({ name, columns }) => `SELECT ${columns.join(", ")} FROM ${name}`);
  const printed = execFileSync(
    "node_modules/.bin/wrangler",
    ["d1", "execute", "DB", ...process.argv.slice(2), "--json", "--command", selects.join("; ")],
    { encoding: "utf8", maxBuffer: 2 ** 28 },
  );
  // Wrangler may say other things first.
  const answers = JSON.parse(printed.slice(printed.search(/^\[/m))) as { results: Row[] }[];
  return markOf(
    tables.map(({ columns }, i) =>
      (answers[i]?.results ?? []).map((row) => columns.map((column) => row[column] ?? null)),
    ),
  );
}

// Wrangler also runs this to start the site on this Mac, where the sample is what people should see,
// and to write types. Neither puts anything on the site.
if (!["dev", "types"].includes(process.env.WRANGLER_COMMAND ?? "")) {
  const file = `dist/${BUILT_FROM}`;
  const problem = existsSync(file)
    ? whyNot(
        JSON.parse(readFileSync(file, "utf8")) as BuiltFrom,
        () => builtFrom(realListings(), TOWN_LIST),
        markInDatabase,
      )
    : "Nothing is built. Run `pnpm deploy:dev`.";
  if (problem) {
    console.error(`Not deployed. ${problem}`);
    process.exitCode = 1;
  }
}
