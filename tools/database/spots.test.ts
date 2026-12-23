import { expect, test } from "vitest";
import { readableName } from "../../src/rules/names.ts";
import { mappedPlaces } from "./listed.ts";
import { hospitalArea, spotRows } from "./spots.ts";

test("offers only the hospitals that the list of places can show", () => {
  const offered = (unchecked: boolean) =>
    new Set(spotRows(unchecked).flatMap(({ kind, name }) => (kind === "hospital" ? name : [])));
  const listed = (unchecked: boolean) =>
    new Set(mappedPlaces(unchecked).map(({ name }) => readableName(name)));
  expect(offered(false)).toEqual(listed(false));
  expect(offered(true)).toEqual(listed(true));
});

test("puts cities first, and only the biggest hospitals above barangays", () => {
  const rows = spotRows(true);
  const at = (wanted: string) => rows.findIndex(({ name }) => name === wanted);
  expect(at("Quezon City")).toBeLessThan(at("The Medical City"));
  expect(at("The Medical City")).toBeLessThan(at("Pinagbuhatan"));
  expect(at("Pinagbuhatan")).toBeLessThan(at("Alfonso Specialist Hospital"));
});

test.each([
  ["STA. ROSA", "LAGUNA", "REGION IV-A", "Sta. Rosa, Laguna"],
  ["PASIG CITY", "PASIG CITY", "NATIONAL CAPITAL REGION & RIZAL", "Pasig City, Metro Manila"],
  ["ANTIPOLO", "PROVINCE OF RIZAL", "NATIONAL CAPITAL REGION & RIZAL", "Antipolo, Rizal"],
  ["BARILI", "CEBU PROVINCE", "REGION VII", "Barili, Cebu"],
  ["CEBU CITY", "CEBU CITY", "REGION VII", "Cebu City"],
])("says where a hospital in %s is", (town, province, region, area) => {
  expect(hospitalArea({ town, province, region })).toBe(area);
});

test("no two spots look the same", () => {
  const seen = Map.groupBy(spotRows(true), ({ name, area }) => `${name}, ${area}`);
  expect([...seen].filter(([, rows]) => rows.length > 1).map(([shown]) => shown)).toEqual([]);
});
