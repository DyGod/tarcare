import { expect, test } from "vitest";
import { isCovered } from "../../src/rules/area.ts";
import { distanceKm } from "../../src/rules/distance.ts";
import { HMOS } from "../../src/rules/hmos.ts";
import { inMemory } from "../../src/rules/in-memory.ts";
import { readListings } from "../../src/rules/listings.ts";
import { findNearby, isPinned, type Place } from "../../src/rules/nearby.ts";
import { mappedPlaces, readData } from "./listed.ts";

/** Every covered point on a grid over Luzon, Cebu and Davao, sea and small islands included. */
function grid(step: number) {
  const points = [];
  for (let lat = 5; lat < 21.6; lat += step)
    for (let lon = 116.5; lon < 126.8; lon += step) {
      const point = { lat, lon };
      if (isCovered(point)) points.push(point);
    }
  return points;
}

const placesFor = (unchecked: boolean, checked = new Map<number, string>()): Place[] =>
  mappedPlaces(unchecked).map(({ number, name, kind, level, town, lat, lon }) => ({
    id: number,
    name,
    kind,
    level,
    town,
    phone: null,
    lat,
    lon,
    checked: checked.get(number) ?? null,
  }));

test.each([true, false])(
  "is the closest Level 1 to 3 hospital anywhere in the area (unchecked positions: %s)",
  async (unchecked) => {
    const places = placesFor(unchecked);
    const levels = places.filter(({ level }) => level !== null);
    const infirmaries = places.filter(({ kind }) => kind === "infirmary");
    const points = grid(0.1);
    expect(points.length).toBeGreaterThan(5_000);
    for (const at of points) {
      const { er, infirmary } = await findNearby(at, inMemory(places));
      const closest = Math.min(...levels.map((place) => distanceKm(at, place)));
      const small = Math.min(...infirmaries.map((place) => distanceKm(at, place)));
      expect(infirmary?.km).toBe(closest > 25 && small < closest ? small : undefined);
      expect(er?.km, `${at.lat}, ${at.lon}`).toBe(closest);
      expect([1, 2, 3]).toContain(er?.level);
    }
  },
);

test("is pinned or the first card for every HMO", async () => {
  const listings = readListings(readData("sample-listings.json"));
  const hospitals = placesFor(true).filter(({ level }) => level !== null);
  const points = grid(0.4).map((at) => ({
    ...at,
    closest: Math.min(...hospitals.map((place) => distanceKm(at, place))),
  }));
  for (const { id } of HMOS) {
    const own = listings.filter(({ hmo }) => hmo === id);
    const places = placesFor(true, new Map(own.map(({ place, checked }) => [place, checked])));
    for (const at of points) {
      const { places: shown, er } = await findNearby(at, inMemory(places));
      if (!er) throw new Error(`There is no ER at ${at.lat}, ${at.lon}.`);
      const onTop = isPinned(er, shown) ? er : shown[0];
      expect(onTop?.kind).toBe("hospital");
      expect(onTop?.km, `${id} at ${at.lat}, ${at.lon}`).toBe(at.closest);
    }
  }
});
