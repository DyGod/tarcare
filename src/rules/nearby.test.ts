import { expect, test } from "vitest";
import { isMatch, isNearbyAnswer, isPoint, kindLabel, nearby, type Place } from "./nearby.ts";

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
const listed = (id: number, north: number): Place => ({
  ...place(id, north),
  checked: "2026-12-22",
});

test("puts the nearest place first", () => {
  const { covered, places } = nearby([place(1, 0.2), place(2, -0.01), place(3, 0.1)], at);
  expect(covered).toBe(true);
  expect(places.map(({ id }) => id)).toEqual([2, 3, 1]);
});

test("leaves out places more than 50 km away", () => {
  expect(nearby([place(1, 0.44), place(2, 0.46)], at).places.map(({ id }) => id)).toEqual([1]);
});

test("shows only the places that list the HMO, when any is near", () => {
  const places = [place(1, 0.1), listed(2, 0.3), listed(3, 0.2)];
  expect(nearby(places, at).places.map(({ id }) => id)).toEqual([3, 2]);
});

test("a match behind 20 nearer places is still found", () => {
  const many = Array.from({ length: 30 }, (_, i) => place(i, i / 100));
  expect(nearby([...many, listed(99, 0.44)], at).places.map(({ id }) => id)).toEqual([99]);
});

test("shows the nearest places when none within 50 km lists the HMO", () => {
  const { places } = nearby([place(1, 0.2), place(2, 0.1), listed(3, 0.46)], at);
  expect(places.map(({ id }) => id)).toEqual([2, 1]);
  expect(places.some(isMatch)).toBe(false);
});

test("does not offer a place across the water to someone outside the area", () => {
  const dumaguete = { lat: 9.307, lon: 123.308 };
  const oslob = { ...place(1, 0), lat: 9.52, lon: 123.43 };
  expect(nearby([oslob], dumaguete)).toEqual({ covered: false, places: [] });
});

test("says a covered spot with nothing near is covered", () => {
  expect(nearby([place(1, 2)], at)).toEqual({ covered: true, places: [] });
});

test("shows at most 20 places", () => {
  const many = Array.from({ length: 30 }, (_, i) => place(i, i / 100));
  expect(nearby(many, at).places).toHaveLength(20);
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
  expect(isNearbyAnswer(nearby([place(1, 0.1)], at))).toBe(true);
  expect(isNearbyAnswer({ covered: true, places: [{ name: "No position" }] })).toBe(false);
  expect(isNearbyAnswer({ error: "Down" })).toBe(false);
  const undated = { ...place(1, 0.1), km: 1, checked: undefined };
  expect(isNearbyAnswer({ covered: true, places: [undated] })).toBe(false);
});

test("an infirmary is never labelled as a hospital level", () => {
  expect(kindLabel({ kind: "infirmary", level: null })).toBe("Infirmary");
  expect(kindLabel({ kind: "hospital", level: 3 })).toBe("Level 3");
});
