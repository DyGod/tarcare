import { expect, test } from "vitest";
import { isEnough, isSpotsAnswer, nameWithArea, spotKeys } from "./spots.ts";

test.each([
  ["", false],
  ["q", false],
  [" q ", false],
  ["--", false],
  [" -- ", false],
  ["ñ", false],
  ["qc", true],
  ["17", true],
])("asks only when there is enough to ask: '%s'", (typed, enough) => {
  expect(isEnough(typed)).toBe(enough);
});

test("a name with a hyphen is found with and without it", () => {
  expect(spotKeys(["Lapu-Lapu", "Opon"])).toBe("LAPU LAPU ; LAPULAPU ; OPON");
});

test("accepts what the API sends and refuses anything else", () => {
  const cubao = { name: "Cubao", area: "Manila", slug: "cubao,manila", kind: "place" };
  expect(isSpotsAnswer({ spots: [{ ...cubao, lat: 14, lon: 121 }] })).toBe(true);
  expect(isSpotsAnswer({ spots: [] })).toBe(true);
  expect(isSpotsAnswer({ spots: [{ name: "Cubao", area: "Manila" }] })).toBe(false);
  expect(
    isSpotsAnswer({ spots: [{ name: "Cubao", area: "Manila", kind: "place", lat: 14, lon: 121 }] }),
  ).toBe(false);
  expect(isSpotsAnswer({ error: "Down" })).toBe(false);
});

test("a place has its area beside its name only when others are called the same", () => {
  const place = { name: "San Juan", area: "La Union" };
  expect(nameWithArea(place)).toBe("San Juan");
  expect(nameWithArea({ ...place, shared: 1 })).toBe("San Juan, La Union");
});
