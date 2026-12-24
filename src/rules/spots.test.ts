import { describe, expect, test } from "vitest";
import {
  isEnough,
  isSpotsAnswer,
  matchingSlug,
  pickSlug,
  rankSpots,
  readTyped,
  spotKeys,
  TIER,
  type FoundSpot,
  type Tier,
} from "./spots.ts";
import { slugOf } from "./words.ts";

const spot = (tier: Tier, name: string, area: string, ...others: string[]): FoundSpot => ({
  name,
  area,
  slug: [name, ...area.split(", ")].map(slugOf).join(","),
  tier,
  kind: "place",
  lat: 14,
  lon: 121,
  keys: spotKeys([name, ...others]),
});
// Given most important first, as the database does.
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
  expect(only).toEqual({
    name: "Cubao",
    area: "Quezon City",
    slug: "cubao,quezon-city",
    kind: "place",
    lat: 14,
    lon: 121,
  });
});

describe("finds a spot by its slug", () => {
  test("by its words, as they are in the database", () => {
    expect(matchingSlug("pasig")).toBe('keys : ("PASIG")');
    expect(matchingSlug("sta-cruz,quezon-city")).toBe(
      'keys : ("SANTA" AND "CRUZ") AND area_keys : ("QUEZON" AND "CITY")',
    );
    expect(matchingSlug("386,manila")).toBe('keys : ("386") AND area_keys : ("MANILA")');
    expect(matchingSlug("banga-i,plaridel,bulacan,2")).toBe(
      'keys : ("BANGA" AND "I") AND area_keys : ("PLARIDEL" AND "BULACAN")',
    );
  });

  const cubao = spot(TIER.known, "Cubao", "Quezon City");
  const cathedral = spot(TIER.known, "Cubao Cathedral", "Quezon City");
  const pasig = { ...spot(TIER.city, "Pasig", "Metro Manila", "Pasig City"), slug: "pasig" };

  test("only the one that has it, and no more than the page needs", () => {
    const answer = pickSlug("cubao,quezon-city", [cathedral, cubao]);
    expect(answer).toEqual({ spots: rankSpots(readTyped("cubao"), [cubao]) });
    expect(isSpotsAnswer(answer)).toBe(true);
  });

  test("the only city or town with that full name", () => {
    const barangay = spot(TIER.barangay, "Pasig City", "Taguig");
    expect(pickSlug("pasig-city", [pasig, barangay]).spots).toMatchObject([{ slug: "pasig" }]);
    // Another name than the one we show can also be that of a province.
    const bulakan = spot(TIER.town, "Bulakan", "Bulacan", "Bulacan");
    expect(pickSlug("bulacan", [bulakan])).toEqual({ spots: [], named: true });
    const naga = (area: string) => spot(TIER.city, "Naga", area, "Naga City");
    expect(pickSlug("naga-city", [naga("Cebu"), naga("Camarines Sur")])).toEqual({
      spots: [],
      named: true,
    });
  });

  test("never one that is like it, but says when something has that name", () => {
    expect(pickSlug("cubao", [cathedral, cubao])).toEqual({ spots: [], named: true });
    expect(pickSlug("cubao,manila", [cubao])).toEqual({ spots: [], named: true });
    expect(pickSlug("cubao", [cathedral])).toEqual({ spots: [] });
    expect(pickSlug("cubao", [])).toEqual({ spots: [] });
  });
});

test("accepts what the API sends and refuses anything else", () => {
  expect(
    isSpotsAnswer({ spots: rankSpots(readTyped("cubao"), [spot(TIER.known, "Cubao", "Manila")]) }),
  ).toBe(true);
  expect(isSpotsAnswer({ spots: [] })).toBe(true);
  expect(isSpotsAnswer({ spots: [{ name: "Cubao", area: "Manila" }] })).toBe(false);
  expect(
    isSpotsAnswer({ spots: [{ name: "Cubao", area: "Manila", kind: "place", lat: 14, lon: 121 }] }),
  ).toBe(false);
  expect(isSpotsAnswer({ error: "Down" })).toBe(false);
});
