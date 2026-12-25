import { expect, test } from "vitest";
import { hospitalFrom } from "./hospital.ts";
import type { ListedPlace } from "./listed.ts";
import type { Listing } from "./listings.ts";
import {
  aboutTown,
  byHmo,
  daysOf,
  descriptionOfTown,
  moreNeeded,
  nearestOutside,
  pageOfTown,
  spotOf,
  titleOfTown,
  townOf,
} from "./town.ts";

const NCR = "NATIONAL CAPITAL REGION & RIZAL";
const PASIG = { province: "Metro Manila", town: "Pasig City" };
const DAVAO = { province: "Davao City", town: "Davao City" };

let last = 0;
const place = (hmos: string[] = [], change: Partial<ListedPlace> = {}, more: object = {}) => {
  const number = change.number ?? ++last;
  const listed: ListedPlace = {
    ...{
      number,
      name: `HOSPITAL ${number}`,
      kind: "hospital",
      level: 1,
      phone: null,
      street: null,
    },
    ...{ town: "PASIG CITY", province: "PASIG CITY", region: NCR, lat: 14.5, lon: 121 },
    ...{ osm: null, osmName: null, position: "sure" },
    ...change,
  };
  return hospitalFrom(
    listed,
    hmos.map((hmo): Listing => ({
      ...{ place: number, hmo, source: "call", page: null, checked: "2026-12-22" },
      ...more,
    })),
  );
};
const infirmary = { kind: "infirmary", level: null } as const;

test.each([
  ["PASIG CITY", "PASIG CITY", NCR, "Pasig City", "/hospitals/metro-manila/pasig-city/"],
  // A part of a city is not a town of its own.
  ["ERMITA, MANILA", "CITY OF MANILA", NCR, "Manila", "/hospitals/metro-manila/manila/"],
  ["PARAÑAQUE CITY", "X", NCR, "Parañaque City", "/hospitals/metro-manila/paranaque-city/"],
  ["CALAMBA CITY", "LAGUNA", "REGION IV-A", "Calamba City", "/hospitals/laguna/calamba-city/"],
  // A city in no province has the page of a province, and never a second one.
  ["DAVAO CITY", "DAVAO CITY", "REGION XI", "Davao City", "/hospitals/davao-city/"],
  [
    "LAPU-LAPU CITY (OPON)",
    "LAPU-LAPU CITY",
    "REGION VII",
    "Lapu-Lapu City",
    "/hospitals/lapu-lapu-city/",
  ],
])("the hospitals of %s, %s have one page", (town, province, region, name, page) => {
  const found = townOf(place([], { town, province, region }));
  expect(found.town).toBe(name);
  expect(pageOfTown(found)).toBe(page);
});

test("a town needs 3 hospitals with a known HMO before it gets a page", () => {
  const known = () => place(["icare"]);
  expect(moreNeeded([known(), known(), known(), place()])).toBe(0);
  expect(moreNeeded([known(), known(), known(), known()])).toBe(0);
  expect(moreNeeded([known(), known(), place()])).toBe(1);
  expect(moreNeeded([place()])).toBe(3);
  // Many HMOs at one hospital are still one hospital.
  expect(moreNeeded([place(["icare", "maxicare", "etiqa"])])).toBe(2);
});

test("neither an infirmary nor an HMO's own list helps a town to get a page", () => {
  const two = [place(["icare"]), place(["icare"])];
  expect(moreNeeded([...two, place(["icare"], infirmary)])).toBe(1);
  const fromHmo = { source: "hmo" };
  expect(moreNeeded([...two, place(["maxicare"], {}, fromHmo)])).toBe(1);
  for (const source of ["website", "call", "report"])
    expect(moreNeeded([...two, place(["maxicare"], {}, { source })]), source).toBe(0);
});

test("says how many hospitals there are and of how many we know the HMOs, without infirmaries", () => {
  const small = place(["icare"], infirmary);
  expect(aboutTown(PASIG, [place(["icare"]), place(["icare", "avega"]), place(), small])).toBe(
    "We list 3 hospitals and 1 infirmary in Pasig City. We know at least one HMO at 2 of the hospitals.",
  );
  expect(aboutTown(PASIG, [place(["icare"]), place()])).toBe(
    "We list 2 hospitals in Pasig City. We know at least one HMO at 1 of the hospitals.",
  );
  // The page stays when the listings go. It then says what we do not know, and never "0".
  expect(aboutTown(PASIG, [place(), place()])).toBe(
    "We list 2 hospitals in Pasig City. We do not know yet which HMOs are accepted there.",
  );
  // The page then still shows the HMOs of the infirmary.
  expect(aboutTown(PASIG, [place(), small])).toBe(
    "We list 1 hospital and 1 infirmary in Pasig City. We do not know yet which HMOs are accepted at its hospitals.",
  );
});

test("the title and description name the town, and promise no HMO that we do not know", () => {
  const known = [place(["maxicare", "intellicare", "medicard", "icare", "avega"]), place()];
  expect(titleOfTown(PASIG, known)).toBe("Hospitals in Pasig City and the HMOs they list");
  expect(descriptionOfTown(PASIG, known)).toBe(
    "Hospitals in Pasig City that list Maxicare, Intellicare, MediCard and 2 other HMOs. We know at least one HMO at 1 of the 2 hospitals, and say when we checked.",
  );
  expect(descriptionOfTown(PASIG, [place(["icare"])])).toContain("that list iCare. We know");
  expect(descriptionOfTown(PASIG, [place(["maxicare", "medicard", "icare", "etiqa"])])).toContain(
    "iCare and 1 other HMO.",
  );
  for (const places of [[place()], [place(), place(["icare"], infirmary)]])
    expect(titleOfTown(PASIG, places)).toBe("Hospitals in Pasig City: levels and phone numbers");
  expect(descriptionOfTown(PASIG, [place()])).toBe(aboutTown(PASIG, [place()]));
});

test("names the province too, because two can have a town of one name", () => {
  const known = [place(["icare"]), place()];
  const name = { province: "Bulacan", town: "Sta. Maria" };
  expect(titleOfTown(name, known)).toBe("Hospitals in Sta. Maria, Bulacan and the HMOs they list");
  expect(descriptionOfTown(name, known)).toMatch(/^Hospitals in Sta. Maria, Bulacan that list /);
  expect(aboutTown(name, known)).toMatch(/^We list 2 hospitals in Sta. Maria, Bulacan\. /);
  expect(titleOfTown(DAVAO, known)).toBe("Hospitals in Davao City and the HMOs they list");
});

test("lists the hospitals of each HMO, the highest level first and infirmaries last", () => {
  const [small, low, high, none] = [
    place(["icare"], infirmary),
    place(["icare", "avega"]),
    place(["icare", "maxicare"], { level: 3 }),
    place(),
  ];
  expect(
    byHmo([small, low, high, none]).map(({ hmo, places }) => [hmo.id, places.map(({ id }) => id)]),
  ).toEqual([
    ["maxicare", [high.id]],
    ["icare", [high.id, low.id, small.id]],
    ["avega", [low.id]],
  ]);
  expect(byHmo([none])).toEqual([]);
});

test("names the HMOs of each day once, the newest day first", () => {
  const { listings } = place(["maxicare", "icare", "avega"]);
  const [one, two, three] = listings;
  if (!one || !two || !three) throw new Error("There should be three.");
  expect(daysOf([one, { ...two, checked: "2026-12-24" }, three])).toEqual([
    { day: "2026-12-24", hmos: ["iCare"] },
    { day: "2026-12-22", hmos: ["Maxicare", "Avega"] },
  ]);
  expect(daysOf([])).toEqual([]);
});

test("the nearest ERs outside a town are hospitals with a place on the map", () => {
  const other = { town: "TAGUIG", province: "TAGUIG" };
  const [inside, far, near, small, unmapped] = [
    place(),
    place([], { ...other, lat: 14.7 }),
    place([], { ...other, lat: 14.6 }),
    place([], { ...other, ...infirmary }),
    place([], { ...other, position: "missing" }),
  ];
  const outside = nearestOutside(PASIG, { lat: 14.5, lon: 121 }, [
    ...[inside, far, near, small, unmapped],
  ]);
  expect(outside.map(({ id }) => id)).toEqual([near.id, far.id]);
  expect(outside[0]?.km).toBeCloseTo(11.1, 1);
});

test("finds the center of a town among the spots of its own province", () => {
  const spots = [
    { name: "Pasig", area: "Metro Manila", others: ["Pasig City"] },
    { name: "Pasig", area: "Palawan", others: [] },
    { name: "Davao City", area: "Davao Region", others: ["Davao"] },
    { name: "Baguio", area: "Benguet", others: [] },
    { name: "Baliwag", area: "Bulacan", others: ["Baliuag"] },
    { name: "Naga", area: "Cebu", others: ["Naga City"] },
    { name: "Naga", area: "Camarines Sur", others: [] },
    { name: "San Jose", area: "Bulacan", others: [] },
    { name: "San Jose City", area: "Bulacan", others: [] },
  ];
  const find = (province: string, town: string) => spotOf({ province, town }, spots);
  expect(find(PASIG.province, PASIG.town)).toBe(spots[0]);
  expect(find(DAVAO.province, DAVAO.town)).toBe(spots[2]);
  expect(find("Baguio City", "Baguio City")).toBe(spots[3]);
  expect(find("Bulacan", "Baliuag")).toBe(spots[4]);
  expect(find("Naga City", "Naga City")).toBe(spots[6]);
  // Of two that it could be, none is right beyond doubt.
  expect(find("Bulacan", "San Jose")).toBeNull();
  expect(find("Rizal", "Pasig City")).toBeNull();
});
