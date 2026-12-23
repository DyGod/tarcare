import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { isCovered } from "./area.ts";

test.each([
  ["Pasig", 14.5605, 121.0765],
  ["Basco, Batanes", 20.449, 121.97],
  ["Puerto Princesa", 9.74, 118.735],
  ["Matnog, Sorsogon", 12.585, 124.085],
  ["Virac, Catanduanes", 13.584, 124.237],
  ["Santander, Cebu", 9.42, 123.335],
  ["Toledo, Cebu", 10.377, 123.64],
  ["Bantayan, Cebu", 11.168, 123.722],
  ["Davao City", 7.064, 125.608],
  ["Digos", 6.75, 125.357],
])("covers %s", (_, lat, lon) => {
  expect(isCovered({ lat, lon })).toBe(true);
});

test.each([
  ["Iloilo City", 10.72, 122.562],
  ["Dumaguete", 9.307, 123.308],
  ["San Carlos, Negros", 10.483, 123.418],
  ["Tagbilaran", 9.65, 123.855],
  ["Tubigon, Bohol", 9.952, 123.963],
  ["Siquijor", 9.214, 123.515],
  ["Ormoc", 11.006, 124.607],
  ["Allen, Samar", 12.501, 124.283],
  ["Boracay", 11.967, 121.925],
  ["Kidapawan", 7.008, 125.089],
  ["General Santos", 6.113, 125.172],
  ["Bislig", 8.21, 126.32],
  ["Hong Kong", 22.3, 114.17],
])("does not cover %s", (_, lat, lon) => {
  expect(isCovered({ lat, lon })).toBe(false);
});

test("covers every place on our list", () => {
  const file = new URL("../../data/places.json", import.meta.url);
  const places = JSON.parse(readFileSync(file, "utf8")) as {
    name: string;
    lat: number | null;
    lon: number | null;
  }[];
  const left = places.filter(
    ({ lat, lon }) => lat !== null && lon !== null && !isCovered({ lat, lon }),
  );
  expect(left.map(({ name, lat, lon }) => `${name} ${String(lat)} ${String(lon)}`)).toEqual([]);
});
