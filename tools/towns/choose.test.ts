import { expect, test } from "vitest";
import { hospitals } from "../../src/data/hospitals.ts";
import { readTowns, TOWN_LIST, townsIn, withPlaces } from "../../src/data/towns.ts";
import type { Hospital } from "../../src/rules/hospital.ts";
import type { Listing } from "../../src/rules/listings.ts";
import { isSameTown, moreNeeded, pageOfTown, townOf } from "../../src/rules/town.ts";
import { mappedPlaces } from "../database/listed.ts";
import { spotRows } from "../database/spots.ts";
import { addTowns, onlyLive } from "./choose.ts";

const QC = { province: "Metro Manila", town: "Quezon City" };
const PATEROS = { province: "Metro Manila", town: "Pateros" };

const add = (names: string[], kept: Parameters<typeof addTowns>[1] = [], every = hospitals) =>
  addTowns(names, kept, every);
const withSource = (source: "hmo" | "call"): Hospital[] =>
  hospitals.map((place) => ({
    ...place,
    listings: place.listings.map((one): Listing => ({ ...one, source, page: null })),
  }));
// As in a town whose hospitals list an HMO in fewer places than the rule asks.
const withoutListings = (every: Hospital[], keep: number): Hospital[] => {
  const kept = new Set(
    every
      .filter((place) => place.kind === "hospital" && place.listings.length)
      .filter((place) => isSameTown(townOf(place), QC))
      .slice(0, keep)
      .map(({ id }) => id),
  );
  return every.map((place) => (kept.has(place.id) ? place : { ...place, listings: [] }));
};

test("adds a town that meets the rule, also by its name with the province", () => {
  const list = add(["Quezon City", "Davao City", "Manila, Metro Manila"]);
  expect(list).toMatchObject([
    QC,
    { province: "Davao City", town: "Davao City" },
    { province: "Metro Manila", town: "Manila" },
  ]);
  expect(readTowns(JSON.parse(JSON.stringify(list)))).toEqual(list);
  // The towns that were there stay as they were.
  expect(add(["Pasig City"], list).slice(0, 3)).toEqual(list);
});

test("a town that does not meet the rule cannot be added, and then none is", () => {
  expect(moreNeeded(withPlaces(PATEROS).places)).toBeGreaterThan(0);
  expect(() => add(["Quezon City", "Pateros"])).toThrow(/^Pateros, .* more/);
  expect(() => add(["Quezon City"], [], withoutListings(hospitals, 4))).toThrow(
    /^Quezon City, .* 1 more/,
  );
  expect(add(["Quezon City"], [], withoutListings(hospitals, 5))).toHaveLength(1);
  // The listings of the site are already those that it may show, so any source counts.
  expect(add(["Quezon City"], [], withSource("hmo"))).toHaveLength(1);
  expect(add(["Quezon City"], [], withSource("call"))).toHaveLength(1);
});

test("only the listings of tarcare.com decide, never those of dev or the sample", () => {
  expect(() => {
    onlyLive("live");
  }).not.toThrow();
  for (const site of ["dev", "local"] as const)
    expect(() => {
      onlyLive(site);
    }, site).toThrow(`FOR_SITE is "${site}"`);
});

test("a name that is unknown, shared or already there is refused", () => {
  expect(() => add(["Atlantis"])).toThrow('no town "Atlantis"');
  expect(() => add(["San Jose"])).toThrow(/San Jose, .*San Jose, /);
  expect(() => add(["Quezon City"], add(["Quezon City"]))).toThrow("already");
  expect(() => add(["Quezon City", "Quezon City"])).toThrow("already");
});

test("a line that someone typed or changed by hand stops the build", () => {
  const [made] = add(["Quezon City"]);
  expect(readTowns([made])).toEqual([made]);
  for (const typed of [
    QC,
    { ...QC, seal: "" },
    { ...made, town: "Pateros" },
    { ...made, province: "Rizal" },
    "Quezon City",
  ])
    expect(() => readTowns([made, typed]), JSON.stringify(typed)).toThrow("Only `pnpm town`");
  expect(() => readTowns([made, made])).toThrow("there twice");
  expect(() => readTowns({})).toThrow("must be a list");
});

test("the list of town pages was written by the tool, and every town in it has a page to fill", () => {
  expect(() => townsIn(TOWN_LIST)).not.toThrow();
});

test("a town that was added keeps its page when it no longer meets the rule", () => {
  const list = add(["Quezon City"]);
  const [kept] = readTowns(list);
  if (!kept) throw new Error("It is gone.");
  const later = hospitals.map((place) => ({ ...place, listings: [] }));
  expect(moreNeeded(withPlaces(kept, later).places)).toBeGreaterThan(0);
  expect(withPlaces(kept, later).places).toHaveLength(withPlaces(kept).places.length);
});

test("the address of a town page has the slug that the search knows, at the same point", () => {
  const spots = new Map(spotRows(mappedPlaces("dev")).map((spot) => [spot.slug, spot]));
  const names = Map.groupBy(hospitals, (place) => pageOfTown(townOf(place)));
  expect(names.size).toBeGreaterThan(400);
  let found = 0;
  for (const [address, [first]] of names) {
    expect(address).toMatch(/^\/hospitals\/[a-z-]+\/([a-z0-9-]+\/)?$/);
    if (!first) continue;
    try {
      const { near, center } = withPlaces(townOf(first));
      expect(spots.get(near)).toMatchObject({ ...center, kind: "place" });
      found += 1;
    } catch (error) {
      // The map writes the names of a few small towns in another way.
      expect(String(error)).toContain("no spot");
    }
  }
  expect(found / names.size).toBeGreaterThan(0.95);
  expect(withPlaces(QC).near).toBe("quezon-city");
  expect(withPlaces({ province: "Metro Manila", town: "Pasig City" }).near).toBe("pasig");
  expect(withPlaces({ province: "Davao City", town: "Davao City" }).near).toBe("davao");
});
