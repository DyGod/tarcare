import { expect, test } from "vitest";
import {
  findNearby,
  isMatch,
  isNearbyAnswer,
  isPinned,
  isPoint,
  kindLabel,
  shortKind,
  type Place,
} from "./nearby.ts";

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

test("puts the nearest place first", () => {
  const { covered, places } = findNearby(at, [place(1, 0.2), place(2, -0.01), place(3, 0.1)]);
  expect(covered).toBe(true);
  expect(places.map(({ id }) => id)).toEqual([2, 3, 1]);
});

test("leaves out places more than 50 km away", () => {
  expect(findNearby(at, [place(1, 0.44), place(2, 0.46)]).places.map(({ id }) => id)).toEqual([1]);
});

test("shows only the places that list the HMO, when any is near", () => {
  const places = [place(1, 0.1), listed(2, 0.3), listed(3, 0.2)];
  expect(findNearby(at, places).places.map(({ id }) => id)).toEqual([3, 2]);
});

test("a match behind 20 nearer places is still found", () => {
  const many = Array.from({ length: 30 }, (_, i) => place(i, i / 100));
  expect(findNearby(at, [...many, listed(99, 0.44)]).places.map(({ id }) => id)).toEqual([99]);
});

test("shows the nearest places when none within 50 km lists the HMO", () => {
  const { places } = findNearby(at, [place(1, 0.2), place(2, 0.1), listed(3, 0.46)]);
  expect(places.map(({ id }) => id)).toEqual([2, 1]);
  expect(places.some(isMatch)).toBe(false);
});

test("a hospital they came from is not one of the others, and still the nearest ER", () => {
  const places = [listed(1, 0), listed(2, 0.2), place(3, 0.1)];
  const others = findNearby(at, places, 1);
  expect(others.places.map(({ id }) => id)).toEqual([2]);
  expect(others.er?.id).toBe(1);
  // It was the only one that lists the HMO, so nothing may look like a match.
  const none = findNearby(at, [listed(1, 0), place(3, 0.1)], 1);
  expect(none.places.map(({ id, checked }) => [id, checked])).toEqual([[3, null]]);
  expect(none.er?.id).toBe(1);
});

test("does not offer a place across the water to someone outside the area", () => {
  const sandakan = { lat: 5.84, lon: 118.117 };
  const taganak = { ...place(1, 0), lat: 6.083, lon: 118.305 };
  expect(findNearby(sandakan, [taganak])).toEqual({
    covered: false,
    places: [],
    er: null,
    infirmary: null,
  });
});

test("finds the nearest ER beyond 50 km", () => {
  const far = findNearby(at, [place(1, 2), place(2, 1.5), infirmary(3, 0.1)]);
  expect(far).toMatchObject({ covered: true, er: { id: 2 } });
  expect(far.places.map(({ id }) => id)).toEqual([3]);
});

test("the nearest ER is never an infirmary, and ignores the HMO", () => {
  const { places, er } = findNearby(at, [infirmary(1, 0.01), place(2, 0.1), listed(3, 0.2)]);
  expect(er?.id).toBe(2);
  expect(places.map(({ id }) => id)).toEqual([3]);
});

test.each([
  ["a closer one, when the ER is more than 25 km away", [infirmary(1, 0.1), place(2, 0.3)], 1],
  ["the closest one", [infirmary(1, 0.2), infirmary(3, 0.1), place(2, 0.3)], 3],
  ["one beyond 50 km too", [infirmary(1, 0.6), place(2, 1)], 1],
  ["none that is further than the ER", [infirmary(1, 0.4), place(2, 0.3)], undefined],
  ["none when the ER is within 25 km", [infirmary(1, 0.1), place(2, 0.2)], undefined],
])("carries an infirmary beside the ER: %s", (_, all, id) => {
  const { er, infirmary: closer } = findNearby(at, all);
  expect(er?.id).toBe(2);
  expect(closer?.id).toBe(id);
});

test("at the same distance, a match goes first, and then the lowest number", () => {
  for (const all of [
    [place(1, 0.1), listed(3, 0.1), listed(2, 0.1)],
    [listed(2, 0.1), listed(3, 0.1), place(1, 0.1)],
  ]) {
    const { places, er } = findNearby(at, all);
    expect(places.map(({ id }) => id)).toEqual([2, 3]);
    expect(er?.id).toBe(2);
  }
  const { er } = findNearby(at, [place(3, 0.1), place(1, 0.1), place(2, 0.1)]);
  expect(er?.id).toBe(1);
});

test("fails when there is no hospital at all, because an ER must be shown", () => {
  expect(() => findNearby(at, [infirmary(1, 0.01)])).toThrow("no hospital");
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
])("pins the nearest ER unless it is the first card: %s", (_, all, pinned) => {
  const { places, er } = findNearby(at, all);
  if (!er) throw new Error("There is no ER.");
  expect(isPinned(er, places)).toBe(pinned);
});

test("shows at most 20 places", () => {
  const many = Array.from({ length: 30 }, (_, i) => place(i, i / 100));
  expect(findNearby(at, many).places).toHaveLength(20);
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

test("accepts what the API sends and refuses anything else", () => {
  const good = findNearby(at, [infirmary(1, 0.1), place(2, 0.3)]);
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
  for (const wrong of [
    { kind: "clinic" },
    { level: "1" },
    { phone: "(02) 8123 4567" },
    { phone: { show: "(02) 8123 4567" } },
  ])
    expect(isNearbyAnswer({ ...good, places: [{ ...er, ...wrong }] })).toBe(false);
});

test("an infirmary is never labelled as a hospital level", () => {
  expect(kindLabel({ kind: "infirmary", level: null })).toBe("Infirmary");
  expect(kindLabel({ kind: "hospital", level: 3 })).toBe("Level 3");
  expect(shortKind({ kind: "infirmary", level: null })).toBe("Inf");
  expect(shortKind({ kind: "hospital", level: 3 })).toBe("L3");
});

test("a hospital for mental health only is in the list, and never the nearest ER", () => {
  const { places, er } = findNearby(at, [listed(567, 0.01), place(2, 0.1)]);
  expect(places.map(({ id }) => id)).toEqual([567]);
  expect(er?.id).toBe(2);
});
