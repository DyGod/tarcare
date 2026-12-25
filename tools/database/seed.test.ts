import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { HMOS } from "../../src/rules/hmos.ts";
import { distanceKm } from "../../src/rules/distance.ts";
import type { ListedPlace, PlaceEdit } from "../../src/rules/listed.ts";
import { readListings } from "../../src/rules/listings.ts";
import { REACH_KM } from "../../src/rules/nearby.ts";
import { mappedPlaces, readData } from "./listed.ts";

const path = (from: string) => new URL(from, import.meta.url).pathname;
const SAMPLE = path("../../data/sample-listings.json");
const seed = (...args: string[]) =>
  spawnSync(process.execPath, [path("seed.ts"), ...args], { encoding: "utf8" });
const seeded = (table: string, ...args: string[]) =>
  [
    ...seed(...args).stdout.matchAll(new RegExp(`INTO ${table} \\(.*?\\) VALUES \\((\\d+),`, "g")),
  ].map(([, id]) => Number(id));
const edits = new Map(
  (readData("place-edits.json") as PlaceEdit[]).map(({ number, pin }) => [number, pin?.position]),
);
/** Straight from the files, because a fault in mappedPlaces() would be on both sides. */
const at = (...positions: string[]) =>
  (readData("places.json") as ListedPlace[])
    .filter(({ number, position }) => positions.includes(edits.get(number) ?? position))
    .map(({ number }) => number);

test("leaves out map positions that nobody has checked", () => {
  expect(seeded("places", SAMPLE)).toEqual(at("sure"));
});

test("adds them only when asked", () => {
  expect(seeded("places", "--unchecked", SAMPLE)).toEqual(at("sure", "check"));
});

test("drops a listing for a place we cannot map, and says so", () => {
  const listing = { hmo: "maxicare", source: "call", page: null, checked: "2026-12-22" };
  const file = join(mkdtempSync(join(tmpdir(), "listings-")), "listings.json");
  const [mapped] = at("sure");
  const numbers = [mapped, at("missing")[0], 999_999];
  writeFileSync(file, JSON.stringify(numbers.map((place) => ({ ...listing, place }))));
  expect(seeded("listings", file)).toEqual([mapped]);
  expect(seed(file).stderr).toContain("1 listings. Left out 2");
});

test("stops, and says what to do, when the real listings are not there", () => {
  const { status, stdout, stderr } = seed("--unchecked", "admin/data/nothing.json");
  expect({ status, stdout }).toEqual({ status: 1, stdout: "" });
  expect(stderr).toContain("pnpm listings");
});

const sample = readListings(JSON.parse(readFileSync(SAMPLE, "utf8")));

test("every sample listing says it is made up", () => {
  for (const { page } of sample) expect(page).toMatch(/^https:\/\/example\.com\/made-up/);
});

test("the sample has every HMO, and no ValuCare near Baguio", () => {
  expect(new Set(sample.map(({ hmo }) => hmo))).toEqual(new Set(HMOS.map(({ id }) => id)));
  const baguio = { lat: 16.4124, lon: 120.593 };
  const near = mappedPlaces(true).filter((place) => distanceKm(baguio, place) <= REACH_KM);
  const there = new Set(near.map(({ number }) => number));
  const hmos = new Set(sample.flatMap(({ place, hmo }) => (there.has(place) ? hmo : [])));
  expect(hmos).toContain("maxicare");
  expect(hmos).not.toContain("valucare");
});
