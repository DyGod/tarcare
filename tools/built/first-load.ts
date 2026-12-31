// Fails when the first load of any page, compressed, passes the budget. Run it after a build.
// It prints the heaviest page of each kind, because there are more than a thousand.
import { globSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { townNamesIn } from "../../src/data/towns.ts";
import { pageOfTown } from "../../src/rules/town.ts";
import { BUILT_FROM, type BuiltFrom } from "./why-not.ts";
import { filesOf } from "./files.ts";

const BUDGET_KB = 60;
const dist = new URL("../../dist/", import.meta.url);
const pages = globSync("**/*.html", { cwd: dist });
if (!pages.length) throw new Error("Nothing is built. Run `pnpm build` first.");

// Most pages share their files.
const sizes = new Map<string, number>();
function sizeOf(file: string) {
  const size = sizes.get(file) ?? gzipSync(readFileSync(new URL(file, dist))).length;
  sizes.set(file, size);
  return size;
}
const loads = pages.map((page) => ({
  page,
  kb: [page, ...filesOf(page, dist)].reduce((sum, file) => sum + sizeOf(file), 0) / 1000,
}));

// Some of them have the address of a province.
const { townList } = JSON.parse(readFileSync(new URL(BUILT_FROM, dist), "utf8")) as BuiltFrom;
const towns = new Set(
  townNamesIn(townList).map((town) => `${pageOfTown(town).slice(1)}index.html`),
);

function kindOf(page: string) {
  if (/^hospitals\/\d/.test(page)) return "a hospital";
  if (/^hmo\/[^/]+\//.test(page)) return "an HMO";
  if (towns.has(page)) return "a town";
  return /^hospitals\/\D+\//.test(page) ? "a province" : page;
}
for (const [kind, same] of Map.groupBy(loads, ({ page }) => kindOf(page))) {
  const { page, kb } = same.reduce((a, b) => (b.kb > a.kb ? b : a));
  const name = kind === page ? page : `${kind}, the heaviest of ${same.length}, ${page}`;
  console.log(`${name}: ${kb.toFixed(1)} KB of ${BUDGET_KB} KB`);
  if (kb > BUDGET_KB) process.exitCode = 1;
}
