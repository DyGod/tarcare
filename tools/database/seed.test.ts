import { expect, test } from "vitest";
import { listingsIn } from "../../src/data/hospitals.ts";
import { placesOn, type SiteName } from "../../src/data/site.ts";
import { HMOS } from "../../src/rules/hmos.ts";
import { distanceKm } from "../../src/rules/distance.ts";
import { hospitalFrom } from "../../src/rules/hospital.ts";
import type { ListedPlace, PlaceEdit } from "../../src/rules/listed.ts";
import type { Listing } from "../../src/rules/listings.ts";
import { REACH_KM } from "../../src/rules/nearby.ts";
import { mappedPlaces, readData } from "./listed.ts";
import { seed } from "./seed.ts";

const sample = listingsIn("data/sample-listings.json");
const seeded = (table: string, site: SiteName, listings: Listing[] = sample) =>
  [
    ...seed(placesOn(site), listings).fill.matchAll(
      new RegExp(`INTO ${table} \\(.*?\\) VALUES \\((\\d+),`, "g"),
    ),
  ].map(([, id]) => Number(id));
const edits = new Map(
  (readData("place-edits.json") as PlaceEdit[]).map(({ number, pin }) => [number, pin?.position]),
);
// Straight from the files, because a fault in placesOn() would be on both sides.
const at = (...positions: string[]) =>
  [
    ...(readData("places.json") as ListedPlace[]),
    ...(readData("other-places.json") as { number: number; pin: ListedPlace }[]).map(
      ({ number, pin: { position } }) => ({ number, position }),
    ),
  ]
    .filter(({ number, position }) => positions.includes(edits.get(number) ?? position))
    .map(({ number }) => number);

test.each([
  // Never add to this line: a pin that nobody has checked could send someone the wrong way.
  ["live", ["sure"]],
  ["dev", ["sure", "check"]],
  ["local", ["sure", "check"]],
] as const)("on %s, the pages and the database have only positions that are %j", (site, shown) => {
  const wanted = at(...shown);
  const withPoint = placesOn(site).flatMap((place) => {
    const { id, at } = hospitalFrom(place, sample);
    return at ? [id] : [];
  });
  expect(withPoint).toEqual(wanted);
  expect(seeded("places", site)).toEqual(wanted);
  // Two buildings under one name are one spot.
  const offered = seeded("spots", site).map((id) => id % 100_000);
  expect(offered.length).toBeGreaterThan(wanted.length * 0.9);
  expect(offered.filter((id) => !wanted.includes(id))).toEqual([]);
});

test("a place keeps its page when its position may not show, without a trace of it", () => {
  const [hidden] = at("check");
  const place = placesOn("live").find(({ number }) => number === hidden);
  expect(place).toMatchObject({ position: "missing", lat: null, lon: null, osm: null });
  expect(placesOn("live")).toHaveLength(placesOn("dev").length);
});

test("drops a listing for a place that is not on the map, and says so", () => {
  const listing = { hmo: "maxicare", source: "call", page: null, checked: "2026-12-22" } as const;
  const [mapped = 0] = at("sure");
  const numbers = [mapped, at("missing")[0] ?? 0, at("check")[0] ?? 0, 999_999];
  const listings = numbers.map((place) => ({ ...listing, place }));
  expect(seeded("listings", "live", listings)).toEqual([mapped]);
  expect(seed(placesOn("live"), listings).shown).toBe(1);
});

test("stops, and says what to do, when the real listings are not there", () => {
  expect(() => listingsIn("admin/data/nothing.json")).toThrow("pnpm listings");
});

test("every sample listing says it is made up", () => {
  const paged = sample.filter(({ page }) => page !== null);
  // One of each kind that has no page to say so. data/README.md does.
  expect(sample.filter((one) => !paged.includes(one)).map(({ place }) => place)).toEqual([
    659, 659, 659,
  ]);
  for (const { page } of paged) expect(page).toMatch(/^https:\/\/example\.com\/made-up/);
});

test("the sample has every HMO, and no ValuCare near Baguio", () => {
  expect(new Set(sample.map(({ hmo }) => hmo))).toEqual(new Set(HMOS.map(({ id }) => id)));
  const baguio = { lat: 16.4124, lon: 120.593 };
  const near = mappedPlaces("dev").filter((place) => distanceKm(baguio, place) <= REACH_KM);
  const there = new Set(near.map(({ number }) => number));
  const hmos = new Set(sample.flatMap(({ place, hmo }) => (there.has(place) ? hmo : [])));
  expect(hmos).toContain("maxicare");
  expect(hmos).not.toContain("valucare");
});
