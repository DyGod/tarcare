// Stops a deploy of pages that do not have the data of our files and of the database they go with.
// Wrangler runs it before every deploy, also one that someone types by hand. See "build" in
// wrangler.jsonc, which names the site in FOR_SITE.
import { existsSync, readFileSync } from "node:fs";
import { filesFor, shownOn } from "../../src/data/shown.ts";
import { siteOf } from "../../src/data/site.ts";
import { TOWN_LIST } from "../../src/data/towns.ts";
import { markOf, shownTables } from "../database/tables.ts";
import { databaseOf } from "../database/wrangler.ts";
import { builtFrom } from "./data.ts";
import { BUILT_FROM, whyNot, type BuiltFrom } from "./why-not.ts";

const site = siteOf(process.env.FOR_SITE);

async function markInDatabase() {
  const tables = shownTables([]);
  const answers = await databaseOf(site.name).read(
    ...tables.map(({ name, columns }) => `SELECT ${columns.join(", ")} FROM ${name}`),
  );
  return markOf(
    tables.map(({ columns }, i) =>
      (answers[i] ?? []).map((row) => columns.map((column) => row[column] ?? null)),
    ),
  );
}

// Wrangler also runs this to start the site on this Mac, where the sample is what people should see,
// and to write types. Neither puts anything on the site.
if (!["dev", "types"].includes(process.env.WRANGLER_COMMAND ?? "")) {
  const file = `dist/${BUILT_FROM}`;
  const now = () => builtFrom(shownOn(site.name, filesFor(site)), TOWN_LIST);
  const problem = existsSync(file)
    ? await whyNot(JSON.parse(readFileSync(file, "utf8")) as BuiltFrom, site, now, markInDatabase)
    : `Nothing is built. Run \`${site.deploy}\`.`;
  if (problem) {
    console.error(`Not deployed. ${problem}`);
    process.exitCode = 1;
  }
}
