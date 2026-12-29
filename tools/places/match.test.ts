import { expect, test } from "vitest";
import { distanceKm } from "../../src/rules/distance.ts";
import { matcher, settleClaims, telling } from "./match.ts";

const at = (name: string, lat: number, lon: number, other: string[] = []) => ({
  id: name,
  names: [name, ...other],
  lat,
  lon,
  hospital: true,
});

test("spells out short forms and drops company words", () => {
  expect(telling("STA. ROSA MED. CTR., INC.")).toEqual(["SANTA", "ROSA", "MEDICAL", "CENTER"]);
  expect(telling("Dr. Peñafrancia Gen. Hosp.")).toEqual([
    "DOCTOR",
    "PENAFRANCIA",
    "GENERAL",
    "HOSPITAL",
  ]);
});

test("measures distance in kilometres", () => {
  expect(distanceKm({ lat: 14.6, lon: 121 }, { lat: 14.7, lon: 121 })).toBeCloseTo(11.1, 1);
});

const mapped = [
  at("Cardinal Santos Medical Center", 14.602, 121.046),
  at("San Juan Medical Center", 14.6, 121.03),
  at("Metro North Medical Center and Hospital", 14.68, 121.03),
  at("St. Luke's Medical Center", 14.555, 121.048, ["St. Luke's Medical Center Global City"]),
  at("Provincial Hospital", 14.61, 121.03),
];
const find = matcher(mapped);

test("finds the same hospital written another way", () => {
  expect(find("CARDINAL SANTOS MED. CENTER, INC.", { lat: 14.6, lon: 121.03 })).toMatchObject({
    place: { id: "Cardinal Santos Medical Center" },
    trust: "sure",
  });
});

test("ignores the same name in a far town", () => {
  expect(find("CARDINAL SANTOS MEDICAL CENTER", { lat: 10.3, lon: 123.9 })).toBeNull();
});

test("does not match on common words alone", () => {
  expect(find("SANTIAGO MEDICAL CENTER", { lat: 14.6, lon: 121.03 })?.trust).not.toBe("sure");
});

test("is never sure when the word that tells hospitals apart differs", () => {
  expect(
    find("METRO EAST MEDICAL CENTER AND HOSPITAL", { lat: 14.68, lon: 121.03 })?.trust,
  ).not.toBe("sure");
});

test("tries the name with and without what is in brackets", () => {
  expect(find("CARDINAL SANTOS (CSMC) MEDICAL CENTER", { lat: 14.6, lon: 121.03 })?.trust).toBe(
    "sure",
  );
  expect(
    find("GREENHILLS HOSPITAL (FORMERLY CARDINAL SANTOS MEDICAL CENTER)", {
      lat: 14.6,
      lon: 121.03,
    })?.trust,
  ).toBe("sure");
});

test("asks for a check when a hospital is mapped as a clinic", () => {
  const clinic = matcher([{ ...at("Ilagan City Medical Center", 17.14, 121.89), hospital: false }]);
  const town = { lat: 17.14, lon: 121.89 };
  expect(clinic("CITY OF ILAGAN MEDICAL CENTER", town, "hospital")?.trust).toBe("check");
  expect(clinic("CITY OF ILAGAN MEDICAL CENTER", town, "infirmary")?.trust).toBe("sure");
});

test("keeps only the best of two listed places on one mapped place", () => {
  const place = at("Ospital ng Malabon", 14.66, 120.95);
  const claims = [
    { place, score: 0.9, km: 1, trust: "sure" as const },
    { place, score: 1, km: 1, trust: "sure" as const },
    null,
  ];
  expect(settleClaims(claims).map((claim) => claim?.trust)).toEqual(["check", "sure", undefined]);
});
