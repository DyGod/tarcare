// Stops a deploy of pages that do not have the data of the database they go with. Wrangler runs it
// before every deploy, also one that someone types by hand. See "build" in wrangler.jsonc.
// Usage: node tools/built/deployable.ts <how wrangler reaches the database>
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { markOf } from "../database/tables.ts";
import { BUILT_FROM, tables, whyNot } from "./data.ts";

type Row = Record<string, string | number | null>;

function markInDatabase() {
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

// On this Mac the sample is what people should see.
if (process.env.WRANGLER_COMMAND !== "dev") {
  const file = `dist/${BUILT_FROM}`;
  const problem = existsSync(file)
    ? whyNot(JSON.parse(readFileSync(file, "utf8")) as Parameters<typeof whyNot>[0], markInDatabase)
    : "Nothing is built. Run `pnpm deploy:dev`.";
  if (problem) {
    console.error(`Not deployed. ${problem}`);
    process.exitCode = 1;
  }
}
