import { expect, test } from "vitest";
import { hmoOf, HMOS } from "./hmos.ts";
import {
  aboutHmo,
  descriptionOfHmo,
  entriesOf,
  groupsOfHmo,
  headingOfHmo,
  MAIN_HMOS,
  markOf,
  newestDayOfHmo,
  pageOfHmo,
  sourcesOfHmo,
  titleOfHmo,
} from "./hmo-pages.ts";
import { hospitalFrom, type Hospital } from "./hospital.ts";
import type { ListedPlace } from "./listed.ts";
import type { Listing } from "./listings.ts";

const NCR = "NATIONAL CAPITAL REGION & RIZAL";
function hmoNamed(id: string) {
  const found = hmoOf(id);
  if (!found) throw new Error(`${id} is not an HMO.`);
  return found;
}
const MAXICARE = hmoNamed("maxicare");
const ETIQA = hmoNamed("etiqa");

type From = (
  { source: "website"; page: string } | { source: "hmo" | "call" | "report"; page: null }
) & {
  checked?: string;
};
const website: From = { source: "website", page: "https://example.com/a" };

let last = 0;
// Made up. Each place lists the HMOs that it is given, from the source that `from` says.
function place(hmos: string[], change: Partial<ListedPlace> = {}, from: From = website): Hospital {
  const number = change.number ?? ++last;
  const listed: ListedPlace = {
    ...{ number, name: `HOSPITAL ${number}`, kind: "hospital", level: 2, osm: null, osmName: null },
    ...{ phone: null, street: null, town: "PASIG CITY", province: "PASIG CITY", region: NCR },
    ...{ lat: 14.5, lon: 121, position: "sure" },
    ...change,
  };
  return hospitalFrom(
    listed,
    hmos.map((hmo): Listing => ({ place: number, hmo, checked: "2026-12-20", ...from })),
  );
}
const rest = { source: "call", page: null } as const;
const infirmary = { kind: "infirmary", level: null } as const;
const bulacan = { town: "MALOLOS CITY", province: "PROVINCE OF BULACAN", region: "REGION III" };
const davao = { town: "DAVAO CITY", province: "DAVAO CITY", region: "REGION XI" };
const quezon = { town: "CUBAO, QUEZON CITY", province: "QUEZON CITY", region: NCR };

test("there is a page for each of the 8 main HMOs and for no other", () => {
  expect(MAIN_HMOS.map(({ id }) => id)).toEqual(
    HMOS.filter(({ main }) => main).map(({ id }) => id),
  );
  expect(MAIN_HMOS).toHaveLength(8);
  expect(pageOfHmo(MAXICARE)).toBe("/hmo/maxicare/");
});

test("an HMO page has the places that list it and no others, with the listing of that HMO", () => {
  const places = [place(["maxicare"]), place(["etiqa"]), place(["etiqa", "maxicare"]), place([])];
  const found = entriesOf(MAXICARE, places);
  expect(found.map((one) => one.place.id)).toEqual([places[0]?.id, places[2]?.id]);
  expect(found.every(({ listing }) => listing.hmo === "maxicare")).toBe(true);
});

test("places are grouped by province, and those of Metro Manila by city, which come first", () => {
  const places = [
    place(["maxicare"], bulacan),
    place(["maxicare"], quezon),
    place(["maxicare"], davao),
    place(["maxicare"], { ...quezon, town: "PASIG CITY" }),
    place(["maxicare"], bulacan),
    place(["maxicare"], { ...quezon, town: "ERMITA, MANILA", province: "CITY OF MANILA" }),
  ];
  const groups = groupsOfHmo(MAXICARE, places);
  expect(groups.map(({ name }) => name)).toEqual([
    "Manila",
    "Pasig City",
    "Quezon City",
    "Bulacan",
    "Davao City",
  ]);
  expect(groups.map(({ entries }) => entries.length)).toEqual([1, 1, 1, 2, 1]);
  expect(groups.map(({ id }) => id)).toEqual([
    "manila",
    "pasig-city",
    "quezon-city",
    "bulacan",
    "davao-city",
  ]);
  expect(new Set(groups.map(({ id }) => id)).size).toBe(groups.length);
});

test("in a group the hospitals that can treat the most come first, and infirmaries last", () => {
  const [a, b, c, d] = [
    place(["maxicare"], { ...bulacan, name: "ZED", level: 3 }),
    place(["maxicare"], { ...bulacan, name: "ALPHA", level: 1 }),
    place(["maxicare"], { ...bulacan, name: "BETA", ...infirmary }),
    place(["maxicare"], { ...bulacan, name: "ECHO", level: 3 }),
  ];
  const [group] = groupsOfHmo(MAXICARE, [a, b, c, d]);
  expect(group?.entries.map(({ place }) => place.name)).toEqual(["Echo", "Zed", "Alpha", "Beta"]);
});

test("a group says what it holds: hospitals, infirmaries, or only infirmaries", () => {
  const groups = groupsOfHmo(MAXICARE, [
    place(["maxicare"], bulacan),
    place(["maxicare"], { ...bulacan, ...infirmary }),
    place(["maxicare"], { ...davao, ...infirmary }),
  ]);
  expect(groups.map(({ title }) => title)).toEqual([
    "Maxicare hospitals in Bulacan",
    "Maxicare infirmaries in Davao City",
  ]);
  expect(groups.map(({ count }) => count)).toEqual(["1 hospital and 1 infirmary", "1 infirmary"]);
});

test("the newest day is that of this HMO, and none when we know no place", () => {
  const places = [
    place(["maxicare"], {}, { ...website, checked: "2026-12-01" }),
    place(["maxicare", "etiqa"], {}, { ...website, checked: "2026-12-10" }),
    place(["etiqa"], {}, { ...website, checked: "2026-12-28" }),
  ];
  expect(newestDayOfHmo(entriesOf(MAXICARE, places))).toBe("2026-12-10");
  expect(newestDayOfHmo([])).toBeNull();
});

test("the first lines count hospitals and infirmaries apart, and say when we last checked", () => {
  const entries = entriesOf(MAXICARE, [
    place(["maxicare"], {}, { ...website, checked: "2026-12-01" }),
    place(["maxicare"], {}, { ...website, checked: "2026-12-10" }),
    place(["maxicare"], infirmary, { ...website, checked: "2026-12-02" }),
  ]);
  expect(aboutHmo(MAXICARE, entries)).toBe(
    "We know 2 hospitals and 1 infirmary in Luzon, Cebu and the Davao Region that list Maxicare. We last checked one on 10 December 2026. This is not Maxicare's own page, and the list is not complete. A plan can still exclude a hospital.",
  );
});

test("the first lines use the words for one place, and for none", () => {
  const one = entriesOf(ETIQA, [place(["etiqa"], {}, { ...website, checked: "2026-01-05" })]);
  expect(aboutHmo(ETIQA, one)).toBe(
    "We know 1 hospital in Luzon, Cebu and the Davao Region that lists Etiqa. We last checked it on 5 January 2026. This is not Etiqa's own page, and the list is not complete. A plan can still exclude a hospital.",
  );
  expect(aboutHmo(ETIQA, [])).toBe(
    "We do not know yet which hospitals in Luzon, Cebu and the Davao Region list Etiqa. This is not Etiqa's own page. A plan can still exclude a hospital.",
  );
});

test("an HMO with no place has no group and no day, and says only that we do not know", () => {
  expect(groupsOfHmo(ETIQA, [place(["maxicare"])])).toEqual([]);
  expect(sourcesOfHmo(ETIQA, [])).toBe("");
  expect(descriptionOfHmo(ETIQA, [])).toBe(
    "We do not know yet which hospitals list Etiqa. TarCare is not Etiqa: call first.",
  );
});

test("the title and the heading are those of the owner, and the title fits a search result", () => {
  for (const { name } of MAIN_HMOS) {
    expect(titleOfHmo({ name })).toBe(`${name} accredited hospitals by area: TarCare`);
    expect(titleOfHmo({ name }).length).toBeLessThanOrEqual(60);
  }
  expect(headingOfHmo(MAXICARE)).toBe("Maxicare accredited hospitals we know of");
});

test("the description counts places and never says that the list is complete or official", () => {
  const entries = entriesOf(MAXICARE, [place(["maxicare"]), place(["maxicare"], infirmary)]);
  const words = descriptionOfHmo(MAXICARE, entries);
  expect(words).toBe(
    "Hospitals and infirmaries that list Maxicare: 1 hospital and 1 infirmary, by province and city, with phone numbers and the day we checked each. TarCare is not Maxicare.",
  );
  expect(words.split(". ")[0]?.length).toBeLessThanOrEqual(160);
  expect(words).not.toMatch(/official|complete|partner|endorse/i);
});

test("a source is said once for a page that has one, and not again in its groups", () => {
  const entries = entriesOf(MAXICARE, [place(["maxicare"], bulacan), place(["maxicare"], davao)]);
  expect(sourcesOfHmo(MAXICARE, entries)).toBe("All of them are from the hospital's website.");
  expect(
    groupsOfHmo(
      MAXICARE,
      entries.map(({ place }) => place),
    ).map(({ note }) => note),
  ).toEqual(["", ""]);
  expect(sourcesOfHmo(MAXICARE, entries.slice(0, 1))).toBe("It is from the hospital's website.");
});

test("when all of them come from the list of the HMO, the page says so and that TarCare is not the HMO", () => {
  const own = { source: "hmo", page: null } as const;
  const entries = entriesOf(MAXICARE, [place(["maxicare"], {}, own), place(["maxicare"], {}, own)]);
  expect(sourcesOfHmo(MAXICARE, entries)).toBe(
    "All of them are from Maxicare's own list. TarCare is still not Maxicare.",
  );
});

test("when most come from the list of the HMO, the page says most, with the numbers", () => {
  const own = { source: "hmo", page: null } as const;
  const entries = entriesOf(MAXICARE, [
    place(["maxicare"], {}, own),
    place(["maxicare"], {}, own),
    place(["maxicare"], {}),
  ]);
  expect(sourcesOfHmo(MAXICARE, entries)).toBe(
    "Most of them are from Maxicare's own list. By source: 2 from Maxicare's own list and 1 from the hospital's website. TarCare is still not Maxicare.",
  );
});

test("when a page has two sources, a group says its own, and marks the places that differ", () => {
  const own = { source: "hmo", page: null } as const;
  const places = [
    place(["maxicare"], bulacan),
    place(["maxicare"], bulacan),
    place(["maxicare"], { ...bulacan, name: "WARD" }, rest),
    place(["maxicare"], davao, own),
  ];
  expect(sourcesOfHmo(MAXICARE, entriesOf(MAXICARE, places))).toBe(
    "By source: 2 from the hospital's website, 1 from Maxicare's own list and 1 from a call to the hospital.",
  );
  const [first, second] = groupsOfHmo(MAXICARE, places);
  expect(first?.note).toBe(
    "Places without a mark are from the hospital's website. The others say where theirs is from.",
  );
  expect(first?.entries.map((entry) => markOf(first, entry, MAXICARE))).toEqual([
    null,
    null,
    "from a call to the hospital",
  ]);
  expect(second?.note).toBe("It is from Maxicare's own list.");
  expect(second?.entries.map((entry) => markOf(second, entry, MAXICARE))).toEqual([null]);
});
