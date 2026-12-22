import { expect, test } from "vitest";
import { townFinder } from "./towns.ts";

const find = townFinder({
  provinces: [
    { names: ["Quezon"], lat: 14.0, lon: 121.9 },
    { names: ["Ilocos Sur"], lat: 17.2, lon: 120.5 },
  ],
  towns: [
    { names: ["Quezon"], lat: 14.0, lon: 122.18 },
    { names: ["Quezon City"], lat: 14.65, lon: 121.05 },
    { names: ["Santa Maria"], lat: 14.82, lon: 120.96 },
    { names: ["Santa Maria"], lat: 17.37, lon: 120.48 },
    { names: ["City of San Fernando"], lat: 15.03, lon: 120.69 },
  ],
});

test("tells Quezon City from the town of Quezon", () => {
  expect(find("QUEZON CITY", "QUEZON CITY")).toMatchObject({ lat: 14.65 });
  expect(find("QUEZON", "QUEZON")).toMatchObject({ lat: 14.0 });
});

test("picks the town in the listed province when a name repeats", () => {
  expect(find("STA. MARIA", "ILOCOS SUR")).toMatchObject({ lat: 17.37 });
});

test("reads 'City of X' and 'X City' as one name", () => {
  expect(find("SAN FERNANDO CITY", "PAMPANGA")).toMatchObject({ lat: 15.03 });
});

test("falls back to the city a district belongs to", () => {
  expect(find("NOVALICHES", "QUEZON CITY")).toMatchObject({ lat: 14.65 });
});

test("uses the city's own point over the middle of its boundary", () => {
  const davao = townFinder({
    provinces: [],
    towns: [
      { names: ["Davao City"], lat: 7.07, lon: 125.61 },
      { names: ["Davao City"], lat: 7.3, lon: 125.4 },
    ],
  });
  expect(davao("DAVAO CITY", "DAVAO CITY")).toMatchObject({ lat: 7.07 });
});
