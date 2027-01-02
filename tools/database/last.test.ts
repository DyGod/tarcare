import { expect, test } from "vitest";
import { isCovered } from "../../src/rules/area.ts";
import { distanceKm, type Point } from "../../src/rules/distance.ts";
import { toLast, type Last } from "../../src/rules/last.ts";
import { findNearby, isPinned, type Place } from "../../src/rules/nearby.ts";
import { mappedPlaces } from "./listed.ts";

// Every third place lists the HMO, which is more than any real one has.
const places: Place[] = mappedPlaces("dev").map((place) => ({
  id: place.number,
  name: place.name,
  kind: place.kind,
  level: place.level,
  town: place.town,
  phone: null,
  lat: place.lat,
  lon: place.lon,
  checked: place.number % 3 ? null : "2026-12-22",
}));

const now = new Date("2026-12-22T13:40:00Z");
function save(at: Point, from = places): Last {
  const answer = findNearby(at, from);
  if (!answer.covered) throw new Error("Not covered.");
  return JSON.parse(JSON.stringify(toLast("maxicare", "here", at, answer, now))) as Last;
}

// Finds the point that fits the saved distances best, as someone with the phone could.
function solve({ answer: { places, er } }: Last): Point {
  const known = [...places, er];
  const [first] = known;
  if (!first) throw new Error("Nothing is saved.");
  const missBy = (at: Point) =>
    known.reduce((sum, place) => sum + (distanceKm(at, place) - place.km) ** 2, 0);
  let best: Point = first;
  for (const [reach, step] of [
    [0.5, 0.02],
    [0.03, 0.002],
    [0.003, 0.0002],
  ] as const) {
    const { lat, lon } = best;
    for (let north = -reach; north <= reach; north += step)
      for (let east = -reach; east <= reach; east += step) {
        const at = { lat: lat + north, lon: lon + east };
        if (missBy(at) < missBy(best)) best = at;
      }
  }
  return best;
}

// The same numbers each time, so that a failure can be repeated.
function* randomPoints(count: number) {
  let seed = 7;
  const next = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  while (count > 0) {
    const at = { lat: 6 + next() * 13, lon: 119 + next() * 7 };
    if (!isCovered(at) || !findNearby(at, places).places.length) continue;
    count -= 1;
    yield at;
  }
}
const people: Point[] = [
  { lat: 14.5605, lon: 121.0765 },
  { lat: 16.4124, lon: 120.593 },
  { lat: 17.6132, lon: 121.727 },
  ...randomPoints(20),
];

test("what is saved is the same for everyone in about a square kilometre", () => {
  for (const { lat, lon } of people) {
    const [y, x] = [Math.round(lat * 100) / 100, Math.round(lon * 100) / 100];
    const around = [
      [0, 0],
      [0.0049, 0.0049],
      [0.0049, -0.0049],
      [-0.0049, 0.0049],
      [-0.0049, -0.0049],
    ].map(([north = 0, east = 0]) => ({ lat: y + north, lon: x + east }));
    const all = [{ lat, lon }, ...around].map((one) => save(one));
    const listed = all.map(({ answer }) => answer.places);
    for (const one of listed) expect(one, `${lat}, ${lon}`).toEqual(listed[0]);
    // So the point that fits cannot be near all of them.
    const errors = around.map((at, i) => distanceKm(at, solve(all[i + 1] ?? save(at))));
    expect(Math.max(...errors), `${lat}, ${lon}`).toBeGreaterThan(0.7);
  }
});

// Without an HMO the list has every hospital, and in Manila they stand close together. The corners of a
// square are the farthest from its middle. The squares beside those with a hospital count too.
test(
  "the list is the same in all of a square when it has every hospital",
  { timeout: 30_000 },
  () => {
    const all = places.map((place) => ({ ...place, checked: null }));
    const beside = [-1, 0, 1].flatMap((north) => [-1, 0, 1].map((east) => [north, east] as const));
    const squares = new Set(
      all.flatMap(({ lat, lon }) =>
        beside.map(([y, x]) => `${Math.round(lat * 100) + y},${Math.round(lon * 100) + x}`),
      ),
    );
    const differs = [...squares].filter((square) => {
      const [y = 0, x = 0] = square.split(",").map(Number);
      // The list reaches 50 km, so what is farther than about 100 km away changes nothing in it.
      const near = all.filter(
        ({ lat, lon }) => Math.abs(lat - y / 100) < 1 && Math.abs(lon - x / 100) < 1,
      );
      const lists = beside
        .filter(([north, east]) => Math.abs(north) === Math.abs(east))
        .map(([north, east]) => ({
          lat: (y + north * 0.4999) / 100,
          lon: (x + east * 0.4999) / 100,
        }))
        .filter(isCovered)
        .map((at) =>
          save(at, near)
            .answer.places.map(({ id }) => id)
            .join(),
        );
      return new Set(lists).size > 1;
    });
    expect(differs).toEqual([]);
  },
);

test("the list says no more where hospitals stand close together and none lists the HMO", () => {
  const unlisted = places.map((place) => ({ ...place, checked: null }));
  for (const at of [
    { lat: 14.68587, lon: 120.99447 },
    { lat: 14.62766, lon: 121.00505 },
    { lat: 14.59796, lon: 120.99558 },
  ]) {
    const middle = { lat: Math.round(at.lat * 100) / 100, lon: Math.round(at.lon * 100) / 100 };
    expect(save(at, unlisted).answer.places).toEqual(save(middle, unlisted).answer.places);
  }
});

test("the nearest ER and the closer infirmary are still the true ones", () => {
  for (const at of people) {
    const real = findNearby(at, places);
    const { answer } = save(at);
    expect(answer.er.id).toBe(real.er?.id);
    expect(answer.infirmary?.id).toBe(real.infirmary?.id);
    // It is on top or first in the list.
    expect(isPinned(answer.er, answer.places) || answer.places[0]?.id === answer.er.id).toBe(true);
  }
});
