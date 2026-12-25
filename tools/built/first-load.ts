// Fails when the first load of any page, compressed, passes the budget. Run it after a build.
import { globSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { filesOf } from "./files.ts";

const BUDGET_KB = 60;
const dist = new URL("../../dist/", import.meta.url);
const pages = globSync("**/*.html", { cwd: dist });
if (!pages.length) throw new Error("Nothing is built. Run `pnpm build` first.");

for (const page of pages) {
  const bytes = [page, ...filesOf(page, dist)].reduce(
    (sum, file) => sum + gzipSync(readFileSync(new URL(file, dist))).length,
    0,
  );
  const kb = bytes / 1000;
  console.log(`${page}: ${kb.toFixed(1)} KB of ${BUDGET_KB} KB`);
  if (kb > BUDGET_KB) process.exitCode = 1;
}
