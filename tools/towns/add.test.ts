import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { filesFor } from "../../src/data/shown.ts";
import { siteOf } from "../../src/data/site.ts";
import type { Listing } from "../../src/rules/listings.ts";

// It reads the listings and writes the list in the folder that it runs in.
const folder = mkdtempSync(join(tmpdir(), "town-"));
afterAll(() => {
  rmSync(folder, { recursive: true });
});
symlinkSync(join(import.meta.dirname, "../../src"), join(folder, "src"));
for (const name of ["data", "admin/data"]) mkdirSync(join(folder, name), { recursive: true });

const { listings: sample } = filesFor(siteOf("local"));
const real = sample.map((one): Listing => ({ ...one, source: "call", page: null }));

function run(live: Listing[]) {
  const write = (name: string, value: unknown) => {
    writeFileSync(join(folder, name), JSON.stringify(value));
  };
  write("data/town-pages.json", []);
  write(siteOf("dev").listings, real);
  write(siteOf("live").listings, live);
  const { stdout, stderr } = spawnSync(
    process.execPath,
    [join(import.meta.dirname, "add.ts"), "Quezon City"],
    { cwd: folder, encoding: "utf8", env: { ...process.env, FOR_SITE: "dev" } },
  );
  const list = JSON.parse(readFileSync(join(folder, "data/town-pages.json"), "utf8")) as unknown[];
  return { said: stdout + stderr, added: list.length };
}

test("only the listings of tarcare.com decide, whatever FOR_SITE says, and never the sample", () => {
  expect(run(real)).toEqual({ said: "Added /hospitals/metro-manila/quezon-city/\n", added: 1 });
  const without = run([]);
  expect(without.said).toContain("needs a listed HMO at 5 more");
  expect(without.added).toBe(0);
  const madeUp = run(sample);
  expect(madeUp.said).toContain("made-up listings");
  expect(madeUp.added).toBe(0);
});
