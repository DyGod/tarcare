import { describe, expect, test } from "vitest";
import { distanceKm, formatKm, roundKm } from "./distance.ts";

const cubao = { lat: 14.6195, lon: 121.0537 };

test("measures a known distance", () => {
  expect(distanceKm(cubao, { lat: 14.5547, lon: 121.0244 })).toBeCloseTo(7.87, 1);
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
    // What is kept says no more than what was shown.
    expect(formatKm(roundKm(km))).toBe(shown);
    expect(roundKm(km)).toBeCloseTo(parseFloat(shown) / (shown.endsWith("km") ? 1 : 1000), 10);
  });
});
