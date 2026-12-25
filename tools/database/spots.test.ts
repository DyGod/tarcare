import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { hashOf, isSlug, numberIn, readAddress } from "../../src/rules/address.ts";
import { readableName } from "../../src/rules/names.ts";
import {
  FIND_SPOTS,
  matchingSlug,
  pickSlug,
  spotKeys,
  TIER,
  type FoundSpot,
} from "../../src/rules/spots.ts";
import { CALLED } from "./called.ts";
import { mappedPlaces, readData } from "./listed.ts";
import { mapSpots, spotRows } from "./spots.ts";

const all = spotRows(mappedPlaces(true));

test("offers only the hospitals that the list of places can show", () => {
  const offered = (unchecked: boolean) =>
    new Set(
      spotRows(mappedPlaces(unchecked)).flatMap(({ kind, name }) =>
        kind === "hospital" ? name : [],
      ),
    );
  const listed = (unchecked: boolean) =>
    new Set(mappedPlaces(unchecked).map(({ name }) => readableName(name)));
  expect(offered(false)).toEqual(listed(false));
  expect(offered(true)).toEqual(listed(true));
});

test("puts cities first, and only the biggest hospitals above barangays", () => {
  const at = (wanted: string) => all.findIndex(({ name }) => name === wanted);
  expect(at("Quezon City")).toBeLessThan(at("The Medical City"));
  expect(at("The Medical City")).toBeLessThan(at("Pinagbuhatan"));
  expect(at("Pinagbuhatan")).toBeLessThan(at("Alfonso Specialist Hospital"));
});

test("no two spots have the same row, and a hospital keeps its own", () => {
  expect(new Set(all.map(({ id }) => id)).size).toBe(all.length);
  const [first, ...others] = mappedPlaces(true);
  if (!first) throw new Error("There are no places.");
  const row = (rows: typeof all) => rows.find(({ place }) => place === first.number);
  expect(row(spotRows([first]))).toEqual(row(all));
  expect(row(spotRows([...others].reverse().concat(first)))).toEqual(row(all));
});

test("no two spots look the same", () => {
  const seen = Map.groupBy(all, ({ name, area }) => `${name}, ${area}`);
  expect([...seen].filter(([, rows]) => rows.length > 1).map(([shown]) => shown)).toEqual([]);
});

const onMap = all.filter(({ kind }) => kind === "place");

test("every spot has a slug of its own, which an address keeps as it is", () => {
  expect(onMap).toHaveLength((readData("spots.json") as unknown[]).length);
  expect(new Set(all.map(({ slug }) => slug)).size).toBe(all.length);
  for (const { slug, place } of all) {
    expect(isSlug(slug), slug).toBe(true);
    expect(readAddress(hashOf({ near: slug })).near).toBe(slug);
    // So a barangay called "386" is never taken for hospital 386.
    expect(numberIn(slug), slug).toBe(place);
  }
});

test("a slug in an address has room for the longest one, and for little else", () => {
  const digitsIn = (slug: string) => slug.replace(/\D/g, "").length;
  const longest = Math.max(...all.map(({ slug }) => slug.length));
  const mostDigits = Math.max(...all.map(({ slug }) => digitsIn(slug)));
  expect(isSlug("a".repeat(longest + 1))).toBe(true);
  expect(isSlug("a".repeat(longest + 10))).toBe(false);
  expect(isSlug(`a${"1".repeat(mostDigits + 1)}`)).toBe(true);
  // The shortest phone number has 7.
  expect(isSlug("call-812-3456")).toBe(false);
});

test("every spot on the map is found by its slug, without reading the whole table", () => {
  const database = new DatabaseSync(":memory:");
  database.exec(mapSpots().fill);
  const find = database.prepare(FIND_SPOTS);
  let read = 0;
  for (const { slug, name, area, lat, lon } of onMap) {
    const found = find.all(matchingSlug(slug)) as unknown as FoundSpot[];
    read += found.length;
    expect(pickSlug(slug, found).spots, slug).toEqual([
      expect.objectContaining({ slug, name, area, lat, lon }),
    ]);
  }
  expect(read / onMap.length).toBeLessThan(5);
  const plan = database.prepare(`EXPLAIN QUERY PLAN ${FIND_SPOTS}`).all(matchingSlug("pasig"));
  // A number after the table's name says that the index for words is used.
  expect(JSON.stringify(plan)).toMatch(/VIRTUAL TABLE INDEX \d+:M/);
});

test("a city is also found by its full name, unless several have it", () => {
  const database = new DatabaseSync(":memory:");
  database.exec(mapSpots().fill);
  const find = database.prepare(FIND_SPOTS);
  const pick = (slug: string) =>
    pickSlug(slug, find.all(matchingSlug(slug)) as unknown as FoundSpot[]);
  for (const city of ["pasig", "cebu", "mandaluyong"])
    expect(pick(`${city}-city`).spots, city).toMatchObject([{ slug: city }]);
  expect(pick("santa-rosa-city").spots).toMatchObject([{ slug: "santa-rosa,laguna" }]);
  for (const shared of ["naga-city", "san-fernando-city", "san-fernando", "bulacan"])
    expect(pick(shared), shared).toEqual({ spots: [], named: true });
});

test.each([
  ["Pasig, Metro Manila", "pasig"],
  ["Parañaque, Metro Manila", "paranaque"],
  ["Cebu City, Cebu", "cebu"],
  // Seven others are called Quezon.
  ["Quezon City, Metro Manila", "quezon-city"],
  ["San Fernando, Pampanga", "san-fernando,pampanga"],
  ["San Fernando, La Union", "san-fernando,la-union"],
  ["Cubao, Quezon City, Metro Manila", "cubao,quezon-city"],
  ["386, Manila, Metro Manila", "386,manila"],
  // The two look the same on screen.
  ["Banga Ⅰ, Plaridel, Bulacan", "banga-i,plaridel,bulacan,1"],
  ["Banga I, Plaridel, Bulacan", "banga-i,plaridel,bulacan,2"],
  ["The Medical City, Pasig City, Metro Manila", "611"],
])("an address calls %s %s", (shown, slug) => {
  expect(all.find(({ name, area }) => `${name}, ${area}` === shown)?.slug).toBe(slug);
});

const CITIES: Record<string, string> = {
  "Metro Manila":
    "Caloocan, Las Piñas, Makati, Malabon, Mandaluyong, Manila, Marikina, Muntinlupa, Navotas, Parañaque, Pasay, Pasig, Quezon City, San Juan, Taguig, Valenzuela",
  Benguet: "Baguio",
  Kalinga: "Tabuk",
  "Ilocos Norte": "Batac, Laoag",
  "Ilocos Sur": "Candon, Vigan",
  "La Union": "San Fernando",
  Pangasinan: "Alaminos, Dagupan, San Carlos, Urdaneta",
  Cagayan: "Tuguegarao",
  Isabela: "Cauayan, Ilagan, Santiago",
  Bataan: "Balanga",
  Bulacan: "Baliwag, Malolos, Meycauayan, San Jose del Monte",
  "Nueva Ecija": "Cabanatuan, Gapan, Muñoz, Palayan, San Jose",
  Pampanga: "Angeles, Mabalacat, San Fernando",
  Tarlac: "Tarlac City",
  Zambales: "Olongapo",
  Cavite: "Bacoor, Carmona, Cavite City, Dasmariñas, General Trias, Imus, Tagaytay, Trece Martires",
  Laguna: "Biñan, Cabuyao, Calamba, San Pablo, San Pedro, Santa Rosa",
  Batangas: "Batangas City, Calaca, Lipa, Santo Tomas, Tanauan",
  Rizal: "Antipolo",
  Quezon: "Lucena, Tayabas",
  "Oriental Mindoro": "Calapan",
  Palawan: "Puerto Princesa",
  Albay: "Legazpi, Ligao, Tabaco",
  "Camarines Sur": "Iriga, Naga",
  Masbate: "Masbate City",
  Sorsogon: "Sorsogon City",
  Cebu: "Bogo, Carcar, Cebu City, Danao, Lapu-Lapu, Mandaue, Naga, Talisay, Toledo",
  "Davao Region": "Davao City",
  "Davao del Norte": "Panabo, Samal, Tagum",
  "Davao del Sur": "Digos",
  "Davao Oriental": "Mati",
};
test.each(Object.entries(CITIES))("has every city of %s", (province, cities) => {
  const listed = new Set(
    all.flatMap(({ tier, area, names }) => (tier === TIER.city && area === province ? names : [])),
  );
  expect(cities.split(", ").filter((city) => !listed.has(city))).toEqual([]);
});

test("names no area after a barangay or a town we do not have", () => {
  const places = all.filter(({ kind }) => kind === "place");
  const towns = new Set(
    places.flatMap(({ tier, name, area }) => (tier <= TIER.town ? `${name}, ${area}` : [])),
  );
  const areas = new Set(places.flatMap(({ area }) => (area.includes(", ") ? area : [])));
  expect([...areas].filter((area) => !towns.has(area))).toEqual([]);
});

test.each([
  ["Kapitolyo, Pasig, Metro Manila", ["PASIG CITY"]],
  ["Cubao, Quezon City, Metro Manila", ["QC", "QUEZON CITY"]],
  ["Rizal Medical Center, Pasig City, Metro Manila", ["PASIG", "METRO MANILA"]],
  [
    "Tondo Medical Center, Tondo, Manila, Metro Manila",
    ["TONDO MANILA METRO MANILA", "MANILA CITY"],
  ],
  ["Chong Hua Hospital, Cebu City", ["CEBU"]],
  ["Bicol Medical Center, Naga City", ["CAMARINES SUR"]],
  ["Lucena, Quezon", ["PROVINCE"]],
])("%s is found under every name of its area", (shown, wanted) => {
  const spot = all.find(({ name, area }) => `${name}, ${area}` === shown);
  expect(spotKeys(spot?.areas ?? []).split(" ; ")).toEqual(expect.arrayContaining(wanted));
});

test.each([
  // A province can have the name of a city that is far from it.
  ["Lucena, Quezon", ["QC", "QUEZON CITY", "METRO MANILA"]],
  ["Capas, Tarlac", ["TARLAC CITY"]],
  ["Cubao, Quezon City, Metro Manila", ["PROVINCE"]],
  // Two cities are called Naga, and PhilHealth means the one in Camarines Sur.
  ["Bicol Medical Center, Naga City", ["CEBU"]],
])("%s is not found under the name of another area", (shown, wrong) => {
  const spot = all.find(({ name, area }) => `${name}, ${area}` === shown);
  const found = spotKeys(spot?.areas ?? []).split(" ; ");
  expect(found).not.toEqual([""]);
  expect(found.filter((key) => wrong.includes(key))).toEqual([]);
});

test("every nickname is of a spot we have", () => {
  const shown = new Set(all.map(({ name, area }) => `${name}, ${area}`));
  expect(Object.keys(CALLED).filter((spot) => !shown.has(spot))).toEqual([]);
});

test("a city is also found when its name is typed as one word", () => {
  const city = all.find(({ name }) => name === "Las Piñas");
  expect(spotKeys(city?.names ?? []).split(" ; ")).toContain("LASPINAS");
});
