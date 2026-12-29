import { expect, test } from "vitest";
import { distanceKm } from "./distance.ts";
import { foundOf, NEAR_KM } from "./found.ts";
import { REACH_KM, type Place } from "./nearby.ts";

const at = { lat: 14.6, lon: 121 };
const hospital = (id: number, lat: number, checked: string | null = "2026-12-22"): Place => ({
  id,
  name: `Place ${id}`,
  kind: "hospital",
  level: 1,
  town: "Manila",
  phone: null,
  lat,
  lon: at.lon,
  checked,
});
const north = (km: number) => at.lat + km / 111.19;

// The last latitude that is within `km` of `at`, and the next one after it, which is not.
function edge(km: number) {
  let [inside, outside] = [at.lat, at.lat + 1];
  while (Math.abs(outside - inside) > Number.EPSILON * 64) {
    const middle = (inside + outside) / 2;
    if (distanceKm(at, { lat: middle, lon: at.lon }) <= km) inside = middle;
    else outside = middle;
  }
  return { inside, outside };
}

test("is near when a hospital that lists the HMO is within 5 km, and far up to 50 km", () => {
  expect(foundOf(at, [hospital(1, north(1))], true)).toBe("near");
  expect(foundOf(at, [hospital(1, north(20))], true)).toBe("far");
  expect(foundOf(at, [hospital(1, north(80))], true)).toBe("none");
});

test("the borders are 5 km and 50 km, and each belongs to the closer word", () => {
  expect([NEAR_KM, REACH_KM]).toEqual([5, 50]);
  for (const [km, closer, further] of [
    [NEAR_KM, "near", "far"],
    [REACH_KM, "far", "none"],
  ] as const) {
    const { inside, outside } = edge(km);
    expect(distanceKm(at, { lat: inside, lon: at.lon })).toBeLessThanOrEqual(km);
    expect(foundOf(at, [hospital(1, inside)], true)).toBe(closer);
    expect(foundOf(at, [hospital(1, outside)], true)).toBe(further);
  }
});

test("the closest one that lists the HMO counts, and one that does not is no match", () => {
  const places = [hospital(1, north(1), null), hospital(2, north(30)), hospital(3, north(90))];
  expect(foundOf(at, places, true)).toBe("far");
  expect(foundOf(at, [hospital(1, north(1), null)], true)).toBe("none");
});

test("an infirmary never counts, however near", () => {
  const infirmary: Place = { ...hospital(1, north(1)), kind: "infirmary", level: null };
  expect(foundOf(at, [infirmary], true)).toBe("none");
  expect(foundOf(at, [infirmary, hospital(2, north(20))], true)).toBe("far");
});

test("the hospital that they already know does not count", () => {
  const places = [hospital(1, north(1)), hospital(2, north(20))];
  expect(foundOf(at, places, true, 1)).toBe("far");
  expect(foundOf(at, places, true, 2)).toBe("near");
  expect(foundOf(at, [hospital(1, north(1))], true, 1)).toBe("none");
});

test("does not depend on how many places an answer shows", () => {
  const crowd = Array.from({ length: 40 }, (_, id) => hospital(id + 1, north(0.5), null));
  expect(foundOf(at, [...crowd, hospital(99, north(4))], true)).toBe("near");
});

test("no HMO picked is its own word, wherever they are", () => {
  expect(foundOf(at, [hospital(1, north(1))], false)).toBe("no-hmo");
  expect(foundOf({ lat: 9.307, lon: 123.308 }, [], false)).toBe("no-hmo");
});

test("outside our area nothing is in reach, even a listed hospital across the water", () => {
  const dumaguete = { lat: 9.307, lon: 123.308 };
  expect(foundOf(dumaguete, [hospital(1, 9.31)], true)).toBe("none");
});
