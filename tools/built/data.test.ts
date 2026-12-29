import { execFileSync, spawnSync } from "node:child_process";
import { globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, vi } from "vitest";
import { hospitals, listings } from "../../src/data/hospitals.ts";
import { placesOn, type SiteName } from "../../src/data/site.ts";
import { TOWN_LIST, withPlaces } from "../../src/data/towns.ts";
import { hospitalFrom } from "../../src/rules/hospital.ts";
import { seed } from "../database/seed.ts";
import { mapSpots } from "../database/spots.ts";
import { markOf, shownTables } from "../database/tables.ts";
import { builtFrom, codeIn, isMadeUp, markOfPages } from "./data.ts";
import { whyNot } from "./why-not.ts";

const root = new URL("../../", import.meta.url).pathname;

const pictures = { madeUp: false, missing: [] };
const built = { ...builtFrom(TOWN_LIST), sample: false, pictures };
const same = () => Promise.resolve(built);

test("the made-up listings are refused before anyone looks at anything else", async () => {
  const look = vi.fn(() => built.mark);
  expect(await whyNot({ ...built, sample: true }, same, look)).toContain("made-up");
  expect(look).not.toHaveBeenCalled();
});

test("only the database with the same data will do", async () => {
  expect(await whyNot(built, same, () => built.mark)).toBeNull();
  expect(await whyNot(built, same, () => "other")).toContain("the same data");
});

test("a checked place without its picture of now, or with a made-up one, is refused", async () => {
  const look = vi.fn(() => built.mark);
  const why = (change: object) =>
    whyNot({ ...built, pictures: { ...pictures, ...change } }, same, look);
  expect(await why({ missing: [607, 58] })).toMatch(
    /2 checked places .*\/hospitals\/607\/.*`pnpm pictures`/,
  );
  expect(await why({ madeUp: true })).toContain("made-up pictures");
  expect(look).not.toHaveBeenCalled();
});

test("pages with another list of town pages than the one in this repo are refused", async () => {
  const look = vi.fn(() => built.mark);
  expect(await whyNot({ ...built, townList: ".cache/made-up-towns.json" }, same, look)).toContain(
    "made-up list of town pages",
  );
  expect(look).not.toHaveBeenCalled();
});

test("pages from before a change to a file, or from other code, are refused", async () => {
  const now = (change: object) => () => Promise.resolve({ ...built, ...change });
  expect(await whyNot(built, now({ pages: "other" }), () => built.mark)).toContain("changed after");
  expect(await whyNot(built, now({ code: "other" }), () => built.mark)).toContain("other code");
});

test("other code is another commit, or a change that is not in one", () => {
  const folder = mkdtempSync(join(tmpdir(), "code-"));
  const git = (...words: string[]) =>
    execFileSync("git", ["-c", "user.name=A", "-c", "user.email=a@example.com", ...words], {
      cwd: folder,
    });
  const write = (text: string) => {
    writeFileSync(join(folder, "astro.config.ts"), text);
  };
  const commit = () => git("commit", "--quiet", "--all", "--message", "A");
  try {
    git("init", "--quiet");
    write("1");
    git("add", ".");
    commit();
    const first = codeIn(folder);
    write("2");
    const changed = codeIn(folder);
    write("3");
    const again = codeIn(folder);
    commit();
    expect(new Set([first, changed, again, codeIn(folder)]).size).toBe(4);
    git("checkout", "--quiet", "HEAD~1");
    expect(codeIn(folder)).toBe(first);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("Git leaves out secrets, whatever site they are for, and everything private", () => {
  const files = [
    ".dev.vars",
    ".dev.vars.dev",
    ".env.dev",
    ".cache/places.sql",
    "admin/data/a.json",
    "pictures/1.webp",
  ];
  const { stdout } = spawnSync("git", ["check-ignore", "--no-index", ...files], {
    cwd: root,
    encoding: "utf8",
  });
  expect(stdout.trim().split("\n")).toEqual(files);
});

test("the mark of the pages changes with all they show, also what is not in the database", () => {
  const places = placesOn("dev");
  const mark = (from = places, all = listings, towns: Parameters<typeof markOfPages>[1] = []) =>
    markOfPages(
      from.map((place) => hospitalFrom(place, all)),
      towns,
    );
  const change = (number: number, how: object) =>
    places.map((place) => (place.number === number ? { ...place, ...how } : place));
  const unmapped = places.find(({ lat }) => lat === null)?.number ?? 0;
  const likely = places.find(({ position }) => position === "check")?.number ?? 0;
  const town = withPlaces({ province: "Metro Manila", town: "Quezon City" });
  const moved = { ...town, center: { lat: 14.6, lon: 121 } };
  const marks = [
    mark(),
    mark(places, listings, [town]),
    mark(places, listings, [moved]),
    mark(change(1, { street: "ANOTHER STREET" })),
    mark(change(1, { website: "https://example.com/another" })),
    mark(change(1, { owner: null })),
    mark(change(1, { isOther: true })),
    mark(change(likely, { position: "sure" })),
    mark(change(unmapped, { name: "ANOTHER NAME" })),
    mark(change(unmapped, { phone: "0917 000 0000" })),
    mark(places, [
      ...listings,
      { place: unmapped, hmo: "maxicare", source: "call", page: null, checked: "2026-12-01" },
    ]),
  ];
  expect(new Set(marks).size).toBe(marks.length);
  expect(mark(placesOn("dev"))).toBe(marks[0]);
});

function filled(name: SiteName) {
  const database = new DatabaseSync(":memory:");
  for (const name of globSync("*.sql", { cwd: `${root}migrations` }).sort())
    database.exec(readFileSync(`${root}migrations/${name}`, "utf8"));
  database.exec(mapSpots().fill);
  database.exec(seed(placesOn(name), listings).fill);
  const mark = () =>
    markOf(
      shownTables([]).map(({ name, columns }) =>
        database
          .prepare(`SELECT ${columns.join(", ")} FROM ${name} ORDER BY random()`)
          .all()
          .map((row) => Object.values(row) as (string | number | null)[]),
      ),
    );
  return { database, mark };
}

test("a database that was filled from the same files has the same mark, until a row changes", () => {
  const { database, mark } = filled("local");
  expect(mark()).toBe(built.mark);
  database.exec("UPDATE places SET phone_show = NULL, phone_dial = NULL WHERE id = 1");
  expect(mark()).not.toBe(built.mark);
});

test("pages with positions that nobody checked are refused where the database has none", async () => {
  // As if the pages alone had forgotten the rule, both when they were built and now.
  const shown = hospitals.filter(({ at, isSure }) => at && !isSure);
  expect(shown.length).toBeGreaterThan(0);
  expect(await whyNot(built, same, filled("live").mark)).toContain("the same data");
});

test("pages for one site are refused on another", async () => {
  const look = vi.fn(() => built.mark);
  expect(await whyNot({ ...built, site: "dev" }, same, look)).toContain("for the dev site");
  expect(look).not.toHaveBeenCalled();
});

// With real pages it would go on to read the database.
test.skipIf(!isMadeUp(listings))(
  "wrangler refuses to deploy the sample to dev or live",
  () => {
    for (const site of [["--env", "dev"], []]) {
      const { status, stdout, stderr } = spawnSync(
        `${root}node_modules/.bin/wrangler`,
        ["deploy", "--dry-run", ...site],
        { cwd: root, encoding: "utf8" },
      );
      expect(status).toBe(1);
      expect(stdout + stderr).toContain("Not deployed. These pages have the made-up listings.");
    }
  },
  30_000,
);

test("wrangler writes its types whatever is built, because nothing goes on the site", () => {
  const { status, stderr } = spawnSync(process.execPath, ["tools/built/deployable.ts"], {
    ...{ cwd: root, encoding: "utf8" },
    env: { ...process.env, WRANGLER_COMMAND: "types" },
  });
  expect([status, stderr]).toEqual([0, ""]);
});
