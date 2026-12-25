// Stops a deploy of pages that do not have the data of our files and of the database they go with.
// Wrangler runs it before every deploy, also one that someone types by hand. See "build" in
// wrangler.jsonc, which names the site in FOR_SITE.
// Usage: node tools/built/deployable.ts
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { site } from "../../src/data/site.ts";
import { markOf, shownTables } from "../database/tables.ts";
import { BUILT_FROM, whyNot, type BuiltFrom } from "./why-not.ts";

type Row = Record<string, string | number | null>;

function markInDatabase() {
  const tables = shownTables([]);
  const selects = tables.map(({ name, columns }) => `SELECT ${columns.join(", ")} FROM ${name}`);
  const printed = execFileSync(
    "node_modules/.bin/wrangler",
    ["d1", "execute", "DB", ...site.database, "--json", "--command", selects.join("; ")],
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

// Loaded late, because it stops without the private listings, and most of the reasons need none.
async function now() {
  const [{ builtFrom }, { TOWN_LIST }] = await Promise.all([
    import("./data.ts"),
    import("../../src/data/towns.ts"),
  ]);
  return builtFrom(TOWN_LIST);
}

// Wrangler also runs this to start the site on this Mac, where the sample is what people should see,
// and to write types. Neither puts anything on the site.
if (!["dev", "types"].includes(process.env.WRANGLER_COMMAND ?? "")) {
  const file = `dist/${BUILT_FROM}`;
  const problem = existsSync(file)
    ? await whyNot(JSON.parse(readFileSync(file, "utf8")) as BuiltFrom, now, markInDatabase)
    : `Nothing is built. Run \`${site.deploy}\`.`;
  if (problem) {
    console.error(`Not deployed. ${problem}`);
    process.exitCode = 1;
  }
}
