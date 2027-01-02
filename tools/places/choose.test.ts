import { describe, expect, test } from "vitest";
import { chooseSpots, type MappedSpot } from "./choose.ts";

const PASIG = { lat: 14.5605, lon: 121.0765 };
const mapped = (tags: Record<string, string>, rest: Partial<MappedSpot> = {}): MappedSpot => ({
  id: "n1",
  kind: "place" in tags && tags.place !== "square" ? "settlement" : "landmark",
  ...PASIG,
  metres: 0,
  in: { town: "Pasig", province: "Metro Manila" },
  codes: [],
  tags,
  ...rest,
});
const barangay = (
  name: string,
  rest: Partial<MappedSpot> = {},
  more: Record<string, string> = {},
) => mapped({ name, place: "quarter", admin_level: "10", ...more }, rest);
const names = (...all: MappedSpot[]) => chooseSpots(all).map(({ name }) => name);

describe("keeps what people would type", () => {
  test.each([
    { name: "SM Center Pasig", shop: "mall" },
    { name: "Kapasigan", place: "quarter", admin_level: "10" },
    { name: "Greenwoods", place: "neighbourhood" },
    { name: "Immaculate Conception Cathedral", amenity: "place_of_worship" },
    { name: "Pasig City Hall", amenity: "townhall" },
    { name: "Pasig Mega Market", amenity: "marketplace" },
    { name: "Plaza Rizal", leisure: "park" },
    { name: "Rizal Park", wikipedia: "en:Rizal Park" },
    { name: "Camp Crame", landuse: "commercial" },
    { name: "Colon Obelisk", memorial: "obelisk" },
    { name: "Rizal High School", amenity: "school", wikidata: "Q1" },
  ])("$name", (tags) => {
    expect(names(mapped(tags, { metres: 400 }))).toEqual([tags.name]);
  });
});

describe("drops what nobody would", () => {
  test.each([
    { name: "Purok 2", place: "neighbourhood", admin_level: "11" },
    { name: "Ugong Barangay Hall", amenity: "townhall" },
    { name: "Bagong Ilog Elementary School", amenity: "school" },
    { name: "Santo Niño Chapel", amenity: "place_of_worship" },
    { name: "Pocket Garden", leisure: "park" },
    { name: "Building 3", amenity: "marketplace" },
    { name: "Rosario UV Express Terminal", amenity: "bus_station" },
    { name: "Corner Stores", landuse: "retail" },
  ])("$name", (tags) => {
    expect(names(mapped(tags))).toEqual([]);
  });
});

test("covers cities and towns everywhere, and the rest only where we list hospitals", () => {
  const tacloban = { lat: 11.244, lon: 125.004, in: { town: "Tacloban", province: "Leyte" } };
  expect(
    chooseSpots([
      mapped({ name: "Tacloban", place: "city", admin_level: "6" }, tacloban),
      barangay("Abucay", tacloban),
      mapped({ name: "Robinsons Place Tacloban", shop: "mall", wikidata: "Q1" }, tacloban),
    ]),
  ).toMatchObject([{ name: "Tacloban", area: "Leyte" }]);
  const abroad = { in: { town: null, province: null } };
  expect(names(mapped({ name: "Sandakan", place: "city" }, abroad))).toEqual([]);
});

test("says which town and province a spot is in, or only the province when the town is not sure", () => {
  const abra = { lat: 17.6, lon: 120.6, in: { town: null, province: "Abra" } };
  expect(
    chooseSpots([barangay("Ugong"), barangay("Calaba", abra)]).map(({ area }) => area),
  ).toEqual(["Pasig, Metro Manila", "Abra"]);
});

test("puts cities first, then towns, well-known spots, barangays and the rest", () => {
  expect(
    names(
      mapped({ name: "Greenwoods", place: "neighbourhood" }),
      barangay("Oranbo", {}, { population: "3000" }),
      barangay("Pinagbuhatan", {}, { population: "160000" }),
      mapped({ name: "Ortigas", railway: "station" }),
      mapped({ name: "Pateros", place: "town", admin_level: "6" }),
      mapped({ name: "Pasig", place: "city", admin_level: "6" }),
    ),
  ).toEqual(["Pasig", "Pateros", "Ortigas Station", "Pinagbuhatan", "Oranbo", "Greenwoods"]);
});

test("puts towns where we list hospitals before the others", () => {
  const town = (province: string, at: { lat: number; lon: number }, population: string) =>
    mapped(
      { name: "San Isidro", place: "town", population },
      { ...at, in: { town: "San Isidro", province } },
    );
  const bohol = town("Bohol", { lat: 9.86, lon: 123.95 }, "90000");
  const isabela = town("Isabela", { lat: 16.73, lon: 121.63 }, "30000");
  expect(chooseSpots([bohol, isabela]).map(({ area }) => area)).toEqual(["Isabela", "Bohol"]);
});

test("keeps one of a point and a border for the same barangay, at the point", () => {
  const border = barangay(
    "Ugong",
    { id: "r1", kind: "barangay", lat: 14.58 },
    { population: "28000" },
  );
  expect(chooseSpots([border, barangay("Ugong")])).toMatchObject([{ name: "Ugong", lat: 14.5605 }]);
});

test("keeps a barangay in the city of its point when its border reaches into the next", () => {
  const codes = ["137607020"];
  const makati = { town: "Makati", province: "Metro Manila" };
  const taguig = { town: "Taguig", province: "Metro Manila" };
  const border = { id: "r1", kind: "barangay" as const, lat: 14.543, in: makati };
  const point = barangay("Fort Bonifacio", { codes, in: taguig, lat: 14.549 });
  expect(chooseSpots([barangay("Fort Bonifacio", { ...border, codes }), point])).toMatchObject([
    { area: "Taguig, Metro Manila", lat: 14.549 },
  ]);
  // Without the same code they are two barangays that share a name.
  expect(chooseSpots([barangay("Fort Bonifacio", border), point])).toHaveLength(2);
});

test("keeps one of two landmarks side by side that share a name", () => {
  const grounds = { name: "SM North EDSA", old_name: "SM City North EDSA", wikidata: "Q1" };
  const mall = { name: "SM City North Edsa", shop: "mall" };
  expect(chooseSpots([mapped(mall), mapped(grounds)])).toMatchObject([
    { name: "SM North EDSA", others: ["SM City North EDSA"] },
  ]);
  expect(names(mapped(mall, { lat: 14.57 }), mapped(grounds))).toHaveLength(2);
});

test("a station in Metro Manila is also found by the name of the train", () => {
  const [station] = chooseSpots([mapped({ name: "Ayala", railway: "station" })]);
  expect(station).toMatchObject({ name: "Ayala Station", others: ["LRT Ayala", "MRT Ayala"] });
});

test("drops landmarks that the same town has twice, because nobody could tell them apart", () => {
  const far = { lat: 14.6 };
  const college = { name: "STI College", amenity: "college" };
  expect(names(mapped(college), mapped(college, far))).toEqual([]);
  expect(names(mapped(college), mapped(college, { lat: 14.561 }))).toEqual(["STI College"]);
  expect(names(mapped(college), mapped({ ...college, wikidata: "Q1" }, far))).toEqual([
    "STI College",
  ]);
});

test("keeps the other names that say something new", () => {
  const [pasig] = chooseSpots([
    mapped({
      name: "Pasig",
      place: "city",
      official_name: "City of Pasig",
      alt_name: "Pasig City",
    }),
  ]);
  expect(pasig?.others).toEqual(["Pasig City"]);
  const [city] = chooseSpots([mapped({ name: "Quezon City", place: "city", short_name: "QC" })]);
  expect(city?.others).toEqual(["Quezon", "QC"]);
  const [ugong] = chooseSpots([barangay("Ugong", {}, { official_name: "Barangay Ugong" })]);
  expect(ugong?.others).toEqual([]);
});
