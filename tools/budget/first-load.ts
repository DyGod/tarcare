// Fails when the first load of any page, compressed, passes the budget. Run it after a build.
import { globSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const BUDGET_KB = 60;
const dist = new URL("../../dist/", import.meta.url);
const pages = globSync("**/*.html", { cwd: dist });
if (!pages.length) throw new Error("Nothing is built. Run `pnpm build` first.");

for (const page of pages) {
  const html = readFileSync(new URL(page, dist), "utf8");
  // Every font, style and script the page asks for is named in its HTML.
  const assets = html.matchAll(/(?:href|src)="\/(_astro\/[^"]+)"/g);
  const files = new Set([page, ...[...assets].flatMap(([, file]) => file ?? [])]);
  const bytes = [...files].reduce(
    (sum, file) => sum + gzipSync(readFileSync(new URL(file, dist))).length,
    0,
  );
  const kb = bytes / 1000;
  console.log(`${page}: ${kb.toFixed(1)} KB of ${BUDGET_KB} KB`);
  if (kb > BUDGET_KB) process.exitCode = 1;
}
