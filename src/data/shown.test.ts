import { expect, test } from "vitest";
import { filesFor, shownOn } from "./shown.ts";
import { siteOf } from "./site.ts";

const QC = { province: "Metro Manila", town: "Quezon City" };
const files = { ...filesFor(siteOf("local")), towns: [QC] };

test("two sites made from the same files differ only where a position is not checked", () => {
  const [live, dev] = [shownOn("live", files), shownOn("dev", files)];
  const likely = dev.hospitals.filter(({ at, isSure }) => at && !isSure).map(({ id }) => id);
  expect(likely.length).toBeGreaterThan(0);
  expect(live.hospitals).toHaveLength(dev.hospitals.length);
  live.hospitals.forEach((place, i) => {
    if (likely.includes(place.id)) expect(place.at, place.name).toBeNull();
    else expect(place).toEqual(dev.hospitals[i]);
  });
});

test("everything comes from the files it was given", () => {
  const [first, ...others] = files.places.filter(({ town }) => town.startsWith("QUEZON CITY"));
  if (!first) throw new Error("There is no place in Quezon City.");
  const listing = { hmo: "icare", source: "call", page: null, checked: "2026-12-01" } as const;
  const own = { place: first.number, ...listing };
  const { hospitals, towns } = shownOn("dev", { places: [first], listings: [own], towns: [QC] });
  expect(others.length).toBeGreaterThan(0);
  expect(hospitals).toMatchObject([{ id: first.number, listings: [own] }]);
  expect(towns).toMatchObject([{ ...QC, places: hospitals }]);
  expect(() => shownOn("dev", { places: [], listings: [], towns: [QC] })).toThrow("no places");
});

test("stops, and says what to do, when the real listings are not there", () => {
  expect(() => filesFor({ listings: "admin/data/nothing.json" })).toThrow("pnpm listings");
});
