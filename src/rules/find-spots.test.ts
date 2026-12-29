import { describe, expect, test } from "vitest";
import { findSpots, type RunQuery } from "./find-spots.ts";
import { isSpotsAnswer, spotKeys, TIER, type SpotsAnswer, type Tier } from "./spots.ts";
import { slugOf } from "./words.ts";

const spot = (tier: Tier, name: string, area: string, ...others: string[]) => ({
  name,
  area,
  slug: [name, ...area.split(", ")].map(slugOf).join(","),
  tier,
  kind: "place",
  lat: 14,
  lon: 121,
  keys: spotKeys([name, ...others]),
});
const hospital = () => Promise.resolve(undefined);
async function find(run: RunQuery, asked: object): Promise<SpotsAnswer> {
  const answer = await findSpots(asked, { run, hospital });
  if ("error" in answer) throw new Error(answer.error);
  return answer;
}
const findTyped = (run: RunQuery, text: string) => find(run, { text });
const findSlug = (run: RunQuery, slug: string) => find(run, { slug });
// Finds these, given most important first, as the database does.
const having =
  (...spots: ReturnType<typeof spot>[]): RunQuery =>
  () =>
    Promise.resolve(spots);
const order = async (typed: string, ...spots: ReturnType<typeof spot>[]) =>
  (await findTyped(having(...spots), typed)).spots.map(({ name, area }) => `${name}, ${area}`);
const top = async (...args: Parameters<typeof order>) => (await order(...args))[0];
// What a search looks for, when each query finds these.
async function asked(
  search: (run: RunQuery) => Promise<unknown>,
  ...found: ReturnType<typeof spot>[]
) {
  const values: string[] = [];
  await search((_query, value) => {
    values.push(value);
    return Promise.resolve(found);
  });
  return values;
}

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
  ])("%s", async (typed, whole, last) => {
    const words = [
      ...whole.map((word) => `"${word}"`),
      `(${last.map((start) => `"${start}" *`).join(" OR ")})`,
    ].join(" AND ");
    expect(await asked((run) => findTyped(run, typed))).toEqual([
      `keys : (${words})`,
      `{keys area_keys} : (${words})`,
    ]);
  });
});

describe("puts first", () => {
  const { city, town, known, barangay, other } = TIER;

  test("the exact name, however it is written", async () => {
    expect(
      await order(
        "CUBAO",
        spot(known, "Cubao Cathedral", "Quezon City"),
        spot(other, "Cubao", "Cebu"),
      ),
    ).toEqual(["Cubao, Cebu", "Cubao Cathedral, Quezon City"]);
    expect(
      await top(
        "the medical city",
        spot(known, "Medical City Clark", "Mabalacat"),
        spot(known, "The Medical City", "Pasig"),
      ),
    ).toBe("The Medical City, Pasig");
    expect(
      await top(
        "city of pasig",
        spot(city, "Pasig", "Metro Manila", "Pasig City"),
        spot(known, "Pasig City Hall", "Pasig"),
      ),
    ).toBe("Pasig, Metro Manila");
  });

  test("a whole name whose area was typed as well", async () => {
    expect(
      await top(
        "san isidro antipolo",
        spot(known, "San Isidro Parish of Antipolo", "Antipolo, Rizal"),
        spot(barangay, "San Isidro", "Antipolo, Rizal"),
      ),
    ).toBe("San Isidro, Antipolo, Rizal");
  });

  test("a well-known spot that holds the words, then what starts with them, then the rest", async () => {
    expect(
      await order(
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

  test("the more important of two that match as well", async () => {
    expect(
      await order("san", spot(city, "San Pedro", "Laguna"), spot(town, "San Ana", "Rizal")),
    ).toEqual(["San Pedro, Laguna", "San Ana, Rizal"]);
  });

  test("the name people can see before another name for the same spot", async () => {
    expect(
      await top(
        "cubao",
        spot(known, "Araneta Center Station", "Quezon City", "Cubao"),
        spot(known, "Cubao", "Quezon City"),
      ),
    ).toBe("Cubao, Quezon City");
    // Unless the other one matters far more.
    expect(
      await top("cebu", spot(city, "Cebu City", "Cebu", "Cebu"), spot(barangay, "Cebu", "Isabela")),
    ).toBe("Cebu City, Cebu");
  });
});

test("shows a short list", async () => {
  const many = Array.from({ length: 30 }, (_, i) =>
    spot(TIER.barangay, `San Isidro ${i}`, "Rizal"),
  );
  expect(await order("san", ...many)).toHaveLength(10);
});

test("sends no more than the page needs", async () => {
  const cubao = spot(TIER.known, "Cubao", "Quezon City");
  const [only] = (await findTyped(having(cubao), "cubao")).spots;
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
  test("by its words, as they are in the database", async () => {
    const looksFor = (slug: string) => asked((run) => findSlug(run, slug));
    expect(await looksFor("pasig")).toEqual(['keys : ("PASIG")']);
    expect(await looksFor("sta-cruz,quezon-city")).toEqual([
      'keys : ("SANTA" AND "CRUZ") AND area_keys : ("QUEZON" AND "CITY")',
    ]);
    expect(await looksFor("386,manila")).toEqual(['keys : ("386") AND area_keys : ("MANILA")']);
    expect(await looksFor("banga-i,plaridel,bulacan,2")).toEqual([
      'keys : ("BANGA" AND "I") AND area_keys : ("PLARIDEL" AND "BULACAN")',
    ]);
  });

  const cubao = spot(TIER.known, "Cubao", "Quezon City");
  const cathedral = spot(TIER.known, "Cubao Cathedral", "Quezon City");
  const pasig = { ...spot(TIER.city, "Pasig", "Metro Manila", "Pasig City"), slug: "pasig" };

  test("only the one that has it, and no more than the page needs", async () => {
    const answer = await findSlug(having(cathedral, cubao), "cubao,quezon-city");
    expect(answer).toEqual(await findTyped(having(cubao), "cubao"));
    expect(isSpotsAnswer(answer)).toBe(true);
  });

  test("the only city or town with that full name", async () => {
    const barangay = spot(TIER.barangay, "Pasig City", "Taguig");
    expect((await findSlug(having(pasig, barangay), "pasig-city")).spots).toMatchObject([
      { slug: "pasig" },
    ]);
    // Another name than the one we show can also be that of a province.
    const bulakan = spot(TIER.town, "Bulakan", "Bulacan", "Bulacan");
    expect(await findSlug(having(bulakan), "bulacan")).toEqual({ spots: [], named: true });
    const naga = (area: string) => spot(TIER.city, "Naga", area, "Naga City");
    expect(await findSlug(having(naga("Cebu"), naga("Camarines Sur")), "naga-city")).toEqual({
      spots: [],
      named: true,
    });
  });

  test("never one that is like it, but says when something has that name", async () => {
    expect(await findSlug(having(cathedral, cubao), "cubao")).toEqual({ spots: [], named: true });
    expect(await findSlug(having(cubao), "cubao,manila")).toEqual({ spots: [], named: true });
    expect(await findSlug(having(cathedral), "cubao")).toEqual({ spots: [] });
    expect(await findSlug(having(), "cubao")).toEqual({ spots: [] });
  });
});

test("looks in the names first, and in the areas only when that finds few", async () => {
  const rizal = Array.from({ length: 10 }, (_, i) => spot(TIER.town, `Rizal ${i}`, "Rizal"));
  const search = (run: RunQuery) => find(run, { text: "rizal", only: "hospitals" });
  expect(await asked(search, ...rizal)).toEqual(['kind : hospital AND keys : (("RIZAL" *))']);
  expect(await asked((run) => find(run, { text: "rizal", only: "x" }), ...rizal)).toEqual([
    'keys : (("RIZAL" *))',
  ]);
  expect(await asked(search, ...rizal.slice(1))).toEqual([
    'kind : hospital AND keys : (("RIZAL" *))',
    'kind : hospital AND {keys area_keys} : (("RIZAL" *))',
  ]);
});

describe("finds a hospital by its number", () => {
  const run: RunQuery = () => Promise.reject(new Error("The spots are not searched for it."));
  const source = {
    run,
    hospital: (number: number) =>
      Promise.resolve(
        number === 611
          ? {
              id: 611,
              name: "TMC",
              town: "Pasig City",
              area: "Pasig City, Metro Manila",
              lat: 14,
              lon: 121,
            }
          : undefined,
      ),
  };

  test("with its province, and no more than the page needs", async () => {
    expect(await findSpots({ slug: "611" }, source)).toEqual({
      spots: [
        {
          ...{ name: "TMC", area: "Pasig City, Metro Manila", slug: "611", kind: "hospital" },
          ...{ place: 611, lat: 14, lon: 121 },
        },
      ],
    });
  });

  test("and says when there is none", async () => {
    expect(await findSpots({ slug: "999999" }, source)).toEqual({ spots: [] });
  });
});

test("what is no slug, or too little or too much text, never reaches the database", async () => {
  const run: RunQuery = () => Promise.reject(new Error("It did."));
  const refused = (asked: unknown) => findSpots(asked, { run, hospital });
  for (const slug of [5, null, "", "here", "Cubao", 'x" OR "y', "0611", "a".repeat(201)])
    expect(await refused({ slug }), String(slug)).toEqual({
      error: "Send what an address calls a place as slug.",
    });
  for (const asked of [null, "cubao", {}, { text: 5 }, { text: "a" }, { text: "a".repeat(101) }])
    expect(await refused(asked), JSON.stringify(asked)).toEqual({
      error: "Send at least 2 letters as text.",
    });
});
