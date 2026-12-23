import { expect, test } from "vitest";
import type { Point } from "./distance.ts";
import { inMemory } from "./in-memory.ts";
import {
  findNearby,
  isMatch,
  isNearbyAnswer,
  isPinned,
  isPoint,
  kindLabel,
  type Place,
} from "./nearby.ts";

/** Also counts how often every place had to be read. */
async function look(places: Place[], from: Point) {
  const source = inMemory(places);
  let wide = 0;
  const everyPlace = () => {
    wide += 1;
    return source.everyPlace();
  };
  return { ...(await findNearby(from, { ...source, everyPlace })), wide };
}

const at = { lat: 14.6, lon: 121 };
const place = (id: number, north: number): Place => ({
  id,
  name: `Place ${id}`,
  kind: "hospital",
  level: 1,
  town: "Manila",
  phone: null,
  lat: at.lat + north,
  lon: at.lon,
  checked: null,
});
const infirmary = (id: number, north: number): Place => ({
  ...place(id, north),
  kind: "infirmary",
  level: null,
});
const listed = (id: number, north: number): Place => ({
  ...place(id, north),
  checked: "2026-12-22",
});

test("puts the nearest place first", async () => {
  const { covered, places } = await look([place(1, 0.2), place(2, -0.01), place(3, 0.1)], at);
  expect(covered).toBe(true);
  expect(places.map(({ id }) => id)).toEqual([2, 3, 1]);
});

test("leaves out places more than 50 km away", async () => {
  expect((await look([place(1, 0.44), place(2, 0.46)], at)).places.map(({ id }) => id)).toEqual([
    1,
  ]);
});

test("shows only the places that list the HMO, when any is near", async () => {
  const places = [place(1, 0.1), listed(2, 0.3), listed(3, 0.2)];
  expect((await look(places, at)).places.map(({ id }) => id)).toEqual([3, 2]);
});

test("a match behind 20 nearer places is still found", async () => {
  const many = Array.from({ length: 30 }, (_, i) => place(i, i / 100));
  expect((await look([...many, listed(99, 0.44)], at)).places.map(({ id }) => id)).toEqual([99]);
});

test("shows the nearest places when none within 50 km lists the HMO", async () => {
  const { places } = await look([place(1, 0.2), place(2, 0.1), listed(3, 0.46)], at);
  expect(places.map(({ id }) => id)).toEqual([2, 1]);
  expect(places.some(isMatch)).toBe(false);
});

test("does not offer a place across the water to someone outside the area", async () => {
  const dumaguete = { lat: 9.307, lon: 123.308 };
  const oslob = { ...place(1, 0), lat: 9.52, lon: 123.43 };
  expect(await look([oslob], dumaguete)).toEqual({
    covered: false,
    places: [],
    er: null,
    infirmary: null,
    wide: 0,
  });
});

test("finds the nearest ER beyond 50 km, and only then reads every place", async () => {
  const far = await look([place(1, 2), place(2, 1.5), infirmary(3, 0.1)], at);
  expect(far).toMatchObject({ covered: true, er: { id: 2 }, wide: 1 });
  expect(far.places.map(({ id }) => id)).toEqual([3]);
  expect(await look([place(1, 2), place(2, 0.4)], at)).toMatchObject({ er: { id: 2 }, wide: 0 });
});

test("a hospital in the corner of the box does not hide a nearer one outside it", async () => {
  // 60 km to the north east, and 55 km to the north.
  const corner = { ...place(1, 0.38), lon: at.lon + 0.4 };
  expect(await look([corner, place(2, 0.495)], at)).toMatchObject({ places: [], er: { id: 2 } });
});

test("the nearest ER is never an infirmary, and ignores the HMO", async () => {
  const { places, er } = await look([infirmary(1, 0.01), place(2, 0.1), listed(3, 0.2)], at);
  expect(er?.id).toBe(2);
  expect(places.map(({ id }) => id)).toEqual([3]);
});

test.each([
  ["a closer one, when the ER is more than 25 km away", [infirmary(1, 0.1), place(2, 0.3)], 1],
  ["the closest one", [infirmary(1, 0.2), infirmary(3, 0.1), place(2, 0.3)], 3],
  ["one beyond 50 km too", [infirmary(1, 0.6), place(2, 1)], 1],
  ["none that is further than the ER", [infirmary(1, 0.4), place(2, 0.3)], undefined],
  ["none when the ER is within 25 km", [infirmary(1, 0.1), place(2, 0.2)], undefined],
])("carries an infirmary beside the ER: %s", async (_, all, id) => {
  const { er, infirmary: closer } = await look(all, at);
  expect(er?.id).toBe(2);
  expect(closer?.id).toBe(id);
});

test("at the same distance, a match goes first, and then the lowest number", async () => {
  for (const all of [
    [place(1, 0.1), listed(3, 0.1), listed(2, 0.1)],
    [listed(2, 0.1), listed(3, 0.1), place(1, 0.1)],
  ]) {
    const { places, er } = await look(all, at);
    expect(places.map(({ id }) => id)).toEqual([2, 3]);
    expect(er?.id).toBe(2);
  }
  const { er } = await look([place(3, 0.1), place(1, 0.1), place(2, 0.1)], at);
  expect(er?.id).toBe(1);
});

test("fails when there is no hospital at all, because an ER must be shown", async () => {
  await expect(look([infirmary(1, 0.01)], at)).rejects.toThrow("no hospital");
});

test.each([
  ["closer than the first match", [place(1, 0.1), listed(2, 0.2)], true],
  [
    "behind an infirmary that is the first match",
    [{ ...infirmary(1, 0.1), checked: "2026-12-22" }, place(2, 0.2)],
    true,
  ],
  ["the first match", [listed(1, 0.1), listed(2, 0.2)], false],
  ["a later match", [{ ...infirmary(1, 0.1), checked: "2026-12-22" }, listed(2, 0.2)], true],
  ["first in a list without matches", [place(1, 0.1), infirmary(2, 0.2)], false],
  ["second in a list without matches", [infirmary(1, 0.1), place(2, 0.2)], true],
  [
    "behind 20 infirmaries",
    [...Array.from({ length: 20 }, (_, i) => infirmary(i, i / 100)), place(99, 0.3)],
    true,
  ],
])("pins the nearest ER unless it is the first card: %s", async (_, all, pinned) => {
  const { places, er } = await look(all, at);
  if (!er) throw new Error("There is no ER.");
  expect(isPinned(er, places)).toBe(pinned);
});

test("shows at most 20 places", async () => {
  const many = Array.from({ length: 30 }, (_, i) => place(i, i / 100));
  expect((await look(many, at)).places).toHaveLength(20);
});

test.each([
  null,
  "14,121",
  {},
  { lat: "14", lon: "121" },
  { lat: Number.NaN, lon: 121 },
  { lat: 91, lon: 121 },
  { lat: 14, lon: 181 },
])("refuses %j as a location", (value) => {
  expect(isPoint(value)).toBe(false);
});

test("accepts what the API sends and refuses anything else", async () => {
  const good = await findNearby(at, inMemory([infirmary(1, 0.1), place(2, 0.3)]));
  const { er, infirmary: closer } = good;
  expect(isNearbyAnswer(good)).toBe(true);
  expect(isNearbyAnswer({ ...good, infirmary: null })).toBe(true);
  expect(isNearbyAnswer({ covered: false, places: [], er: null, infirmary: null })).toBe(true);
  expect(isNearbyAnswer({ ...good, places: [{ name: "No position" }] })).toBe(false);
  expect(isNearbyAnswer({ ...good, er: null })).toBe(false);
  expect(isNearbyAnswer({ ...good, er: closer })).toBe(false);
  expect(isNearbyAnswer({ ...good, infirmary: er })).toBe(false);
  expect(isNearbyAnswer({ error: "Down" })).toBe(false);
  const undated = { ...place(1, 0.1), km: 1, checked: undefined };
  expect(isNearbyAnswer({ ...good, places: [undated] })).toBe(false);
});

test("an infirmary is never labelled as a hospital level", () => {
  expect(kindLabel({ kind: "infirmary", level: null })).toBe("Infirmary");
  expect(kindLabel({ kind: "hospital", level: 3 })).toBe("Level 3");
});
