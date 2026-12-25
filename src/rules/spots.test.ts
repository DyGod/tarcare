import { describe, expect, test } from "vitest";
import {
  isEnough,
  isSpotsAnswer,
  rankSpots,
  readTyped,
  spotKeys,
  TIER,
  type FoundSpot,
  type Tier,
} from "./spots.ts";

const spot = (tier: Tier, name: string, area: string, ...others: string[]): FoundSpot => ({
  name,
  area,
  tier,
  kind: "place",
  lat: 14,
  lon: 121,
  keys: spotKeys([name, ...others]),
});
/** Given most important first, as the database does. */
const order = (typed: string, ...spots: FoundSpot[]) =>
  rankSpots(readTyped(typed), spots).map(({ name, area }) => `${name}, ${area}`);

describe("reads what was typed", () => {
  test.each([
    ["Parañaque", [], ["PARANAQUE"]],
    ["sta. rosa", ["SANTA"], ["ROSA"]],
    ["Brgy. San Isidro", ["SAN"], ["ISIDRO"]],
    ["the medical city", ["MEDICAL"], ["CITY"]],
    ["U.P. Diliman", ["UP"], ["DILIMAN"]],
    ["poblacion Ⅱ", ["POBLACION"], ["II"]],
    // The last word may be unfinished, so it is read as it stands and spelled out.
    ["barangay sta", [], ["STA", "SANTA"]],
    ["city of", [], ["CITY"]],
    ["an", [], ["AN"]],
    ["brgy", [], ["BRGY", "BARANGAY"]],
    ["malapit ako sa Cubao", [], ["CUBAO"]],
    ["nasa SM North po", ["SM"], ["NORTH"]],
    ["barangay sa", [], ["SA"]],
    ["malapit", [], ["MALAPIT"]],
    [" -- ", [], []],
  ])("%s", (typed, whole, last) => {
    expect(readTyped(typed)).toEqual({ whole, last });
  });
});

test.each([
  ["", false],
  ["q", false],
  [" q ", false],
  ["--", false],
  ["ñ", false],
  ["qc", true],
  ["17", true],
])("asks only when there is enough to ask: '%s'", (typed, enough) => {
  expect(isEnough(typed)).toBe(enough);
});

test("a name with a hyphen is found with and without it", () => {
  expect(spotKeys(["Lapu-Lapu", "Opon"])).toBe("LAPU LAPU ; LAPULAPU ; OPON");
});

describe("puts first", () => {
  const { city, town, known, barangay, other } = TIER;

  test("the exact name, however it is written", () => {
    expect(
      order("CUBAO", spot(known, "Cubao Cathedral", "Quezon City"), spot(other, "Cubao", "Cebu")),
    ).toEqual(["Cubao, Cebu", "Cubao Cathedral, Quezon City"]);
    expect(
      order(
        "the medical city",
        spot(known, "Medical City Clark", "Mabalacat"),
        spot(known, "The Medical City", "Pasig"),
      )[0],
    ).toBe("The Medical City, Pasig");
    expect(
      order(
        "city of pasig",
        spot(city, "Pasig", "Metro Manila", "Pasig City"),
        spot(known, "Pasig City Hall", "Pasig"),
      )[0],
    ).toBe("Pasig, Metro Manila");
  });

  test("a whole name whose area was typed as well", () => {
    expect(
      order(
        "san isidro antipolo",
        spot(known, "San Isidro Parish of Antipolo", "Antipolo, Rizal"),
        spot(barangay, "San Isidro", "Antipolo, Rizal"),
      )[0],
    ).toBe("San Isidro, Antipolo, Rizal");
  });

  test("a well-known spot that holds the words, then what starts with them, then the rest", () => {
    expect(
      order(
        "north",
        spot(town, "Upi", "North Cotabato"),
        spot(known, "SM North EDSA", "Quezon City"),
        spot(barangay, "Bay North", "Laguna"),
        spot(barangay, "Northview", "Quezon City"),
      ),
    ).toEqual([
      "SM North EDSA, Quezon City",
      "Northview, Quezon City",
      "Bay North, Laguna",
      "Upi, North Cotabato",
    ]);
  });

  test("the more important of two that match as well", () => {
    expect(order("san", spot(city, "San Pedro", "Laguna"), spot(town, "San Ana", "Rizal"))).toEqual(
      ["San Pedro, Laguna", "San Ana, Rizal"],
    );
  });

  test("the name people can see before another name for the same spot", () => {
    expect(
      order(
        "cubao",
        spot(known, "Araneta Center Station", "Quezon City", "Cubao"),
        spot(known, "Cubao", "Quezon City"),
      )[0],
    ).toBe("Cubao, Quezon City");
    // Unless the other one matters far more.
    expect(
      order("cebu", spot(city, "Cebu City", "Cebu", "Cebu"), spot(barangay, "Cebu", "Isabela"))[0],
    ).toBe("Cebu City, Cebu");
  });
});

test("shows a short list", () => {
  const many = Array.from({ length: 30 }, (_, i) =>
    spot(TIER.barangay, `San Isidro ${i}`, "Rizal"),
  );
  expect(rankSpots(readTyped("san"), many)).toHaveLength(10);
});

test("sends no more than the page needs", () => {
  const [only] = rankSpots(readTyped("cubao"), [spot(TIER.known, "Cubao", "Quezon City")]);
  expect(only).toEqual({ name: "Cubao", area: "Quezon City", kind: "place", lat: 14, lon: 121 });
});

test("accepts what the API sends and refuses anything else", () => {
  expect(
    isSpotsAnswer({ spots: rankSpots(readTyped("cubao"), [spot(TIER.known, "Cubao", "Manila")]) }),
  ).toBe(true);
  expect(isSpotsAnswer({ spots: [] })).toBe(true);
  expect(isSpotsAnswer({ spots: [{ name: "Cubao", area: "Manila" }] })).toBe(false);
  expect(isSpotsAnswer({ error: "Down" })).toBe(false);
});
