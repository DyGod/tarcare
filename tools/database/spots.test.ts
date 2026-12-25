import { expect, test } from "vitest";
import { readableName } from "../../src/rules/names.ts";
import { spotKeys, TIER } from "../../src/rules/spots.ts";
import { CALLED } from "./called.ts";
import { mappedPlaces } from "./listed.ts";
import { hospitalArea, spotRows } from "./spots.ts";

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

test.each([
  ["STA. ROSA", "LAGUNA", "REGION IV-A", "Sta. Rosa, Laguna"],
  ["PASIG CITY", "PASIG CITY", "NATIONAL CAPITAL REGION & RIZAL", "Pasig City, Metro Manila"],
  ["ANTIPOLO", "PROVINCE OF RIZAL", "NATIONAL CAPITAL REGION & RIZAL", "Antipolo, Rizal"],
  ["BARILI", "CEBU PROVINCE", "REGION VII", "Barili, Cebu"],
  ["CEBU CITY", "CEBU CITY", "REGION VII", "Cebu City"],
])("says where a hospital in %s is", (town, province, region, area) => {
  expect(hospitalArea({ town, province, region })).toBe(area);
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
