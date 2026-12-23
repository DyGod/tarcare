import { describe, expect, test } from "vitest";
import { boxAround, distanceKm, formatKm } from "./distance.ts";

const cubao = { lat: 14.6195, lon: 121.0537 };

test("measures a known distance", () => {
  expect(distanceKm(cubao, { lat: 14.5547, lon: 121.0244 })).toBeCloseTo(7.87, 1);
});

test("the box holds every point at its distance", () => {
  const { south, north, west, east } = boxAround(cubao, 50);
  expect(distanceKm(cubao, { lat: north, lon: cubao.lon })).toBeGreaterThanOrEqual(49.999);
  expect(distanceKm(cubao, { lat: south, lon: cubao.lon })).toBeGreaterThanOrEqual(49.999);
  for (const lat of [south, cubao.lat, north])
    for (const lon of [west, east])
      expect(distanceKm(cubao, { lat, lon })).toBeGreaterThanOrEqual(49.999);
});

describe("shows a distance", () => {
  test.each([
    [0, "50\u00a0m"],
    [0.42, "400\u00a0m"],
    [0.96, "950\u00a0m"],
    [0.98, "1.0\u00a0km"],
    [12.34, "12.3\u00a0km"],
  ])("%f as %s", (km, shown) => {
    expect(formatKm(km)).toBe(shown);
  });
});
