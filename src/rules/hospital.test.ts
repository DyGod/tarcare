import { expect, test } from "vitest";
import {
  aboutProvince,
  answerOf,
  dataOf,
  descriptionOf,
  hospitalFrom,
  labelsOf,
  nearbyHospitals,
  newestDay,
  pageOf,
  shortLinkOf,
  previewOf,
  sourcesOf,
  titlesOf,
} from "./hospital.ts";
import type { ListedPlace } from "./listed.ts";
import type { Listing } from "./listings.ts";

const listed: ListedPlace = {
  number: 652,
  name: "ANA'S GENERAL HOSPITAL, INC.",
  kind: "hospital",
  level: 2,
  phone: "8123-4567",
  street: "12 MABINI ST.,, ERMITA,",
  town: "PASIG CITY",
  province: "PASIG CITY",
  region: "NATIONAL CAPITAL REGION & RIZAL",
  lat: 14.5,
  lon: 121,
  osm: "w1",
  osmName: "Ana's",
  position: "sure",
};
const listing = (hmo: string, place = 652): Listing => ({
  place,
  hmo,
  source: "website",
  page: "https://example.com/hmos",
  checked: "2026-12-22",
});
const from = (change: Partial<ListedPlace> = {}, hmos: string[] = []) =>
  hospitalFrom(
    { ...listed, ...change },
    hmos.map((hmo) => listing(hmo)),
  );
const missing = { position: "missing", lat: null, lon: null } as const;

test("a corrected name keeps the address of the page", () => {
  const [before, after] = [from(), from({ name: "Anna's General Hospital" })];
  expect(after.name).not.toBe(before.name);
  expect(pageOf(after.id)).toBe(pageOf(before.id));
  expect(shortLinkOf(after.id)).toBe("/h/652");
});

test("knows whether PhilHealth lists it", () => {
  expect(from().inPhilHealth).toBe(true);
  expect(from({ isOther: true }).inPhilHealth).toBe(false);
});

test("shows only its own HMOs, in the order people pick them from", () => {
  const all = [listing("avega"), listing("etiqa", 7), listing("maxicare")];
  expect(hospitalFrom(listed, all).listings.map(({ hmo }) => hmo)).toEqual(["maxicare", "avega"]);
});

test("shows a listing whatever its source is", () => {
  const all = (["hmo", "call", "report"] as const).map((source, i) => ({
    ...{ place: 652, hmo: ["maxicare", "medicard", "avega"][i] ?? "", source, page: null },
    checked: "2026-12-22",
  }));
  expect(hospitalFrom(listed, all).listings).toEqual(all);
});

test("has a point only when there is one, and says when nobody checked it", () => {
  expect(from()).toMatchObject({ at: { lat: 14.5, lon: 121 }, isSure: true });
  expect(from({ position: "check" })).toMatchObject({ at: { lat: 14.5 }, isSure: false });
  expect(from(missing)).toMatchObject({ at: null, isSure: false });
  // A place that is not on the map must never get directions to an old point.
  expect(from({ position: "missing" }).at).toBeNull();
});

test("says once where all the listings come from, and which HMOs each source is for", () => {
  // Each source, or the page of a website, with its HMOs.
  const sources = (from: Record<string, string[]>) => {
    const { said, links } = sourcesOf(
      Object.entries(from).flatMap(([source, hmos]) =>
        hmos.map((hmo): Listing => {
          const listing = { place: 652, hmo, checked: "2026-12-22" };
          return source === "hmo" || source === "call" || source === "report"
            ? { ...listing, source, page: null }
            : { ...listing, source: "website", page: source };
        }),
      ),
    );
    return [said, ...links.map(({ page, words }) => `${page} ${words}`)];
  };
  const [some, many] = [
    ["maxicare", "medicard"],
    ["philcare", "icare", "etiqa", "cocolife"],
  ];

  expect(sources({ "/a": many })).toEqual([
    "All from the hospital's website.",
    "/a See the hospital's list of HMOs",
  ]);
  expect(sources({ hmo: many })).toEqual(["All from the HMOs' own lists."]);
  expect(sources({ hmo: ["icare"] })).toEqual(["iCare: from its own list."]);
  expect(sources({ call: some })).toEqual(["All from a call to the hospital."]);
  expect(sources({ report: some })).toEqual(["All from visitors' updates."]);

  expect(sources({ hmo: some, report: ["icare"] })).toEqual([
    "Maxicare and MediCard: from their own lists. iCare: from a visitor's update.",
  ]);
  expect(sources({ "/a": many, hmo: some, call: ["avega"] })).toEqual([
    "Maxicare and MediCard: from their own lists. Avega: from a call to the hospital. The others: from the hospital's website.",
    "/a See the hospital's list of HMOs",
  ]);
  expect(sources({ hmo: many, "/a": some })).toEqual([
    "Maxicare and MediCard: from the hospital's website. The others: from the HMOs' own lists.",
    "/a See the hospital's list of HMOs",
  ]);

  expect(sources({ "/a": many, "/b": some })).toEqual([
    "All from the hospital's website.",
    "/b See the hospital's list: Maxicare and MediCard",
    "/a See the hospital's list: the others",
  ]);
});

test("a list shows the cards of at most 4 HMOs, those with their own first, and counts the rest", () => {
  const preview = (...hmos: string[]) => {
    const { shown, more } = previewOf(from({}, hmos).listings);
    return [...shown.map(({ name }) => name), more];
  };
  expect(preview()).toEqual([0]);
  expect(preview("kaiser", "icare", "maxicare")).toEqual(["iCare", "Maxicare", 1]);
  expect(preview("maxicare", "intellicare", "medicard", "philcare", "icare", "avega")).toEqual([
    ...["iCare", "Maxicare", "Intellicare", "MediCard"],
    2,
  ]);
  // Without any of its own, a number alone would say too little.
  expect(preview("kaiser")).toEqual(["Kaiser", 0]);
  expect(preview("kaiser", "avega")).toEqual(["Avega", 1]);
});

const titleFor = (hospital: ReturnType<typeof from>, others: ReturnType<typeof from>[] = []) =>
  titlesOf([hospital, ...others]).get(hospital.id);
const LONG = "Saint Somebody Memorial Medical Center of the Province";

test("the title and description say only what the page has", () => {
  const many = from({}, ["maxicare", "intellicare", "medicard", "philcare", "icare"]);
  expect(titleFor(many)).toBe("HMOs at Ana's General Hospital, Pasig City");
  expect(descriptionOf(many)).toBe(
    "Lists 5 HMOs: iCare, Maxicare, Intellicare, MediCard and PhilCare. Ana's General Hospital, a Level 2 hospital in Pasig City, Metro Manila. Call (02) 8123 4567 before you go.",
  );
  expect(descriptionOf(from({}, ["maxicare"]))).toMatch(/^Lists 1 HMO: Maxicare\. Ana/);
  const more = from({}, [
    "maxicare",
    "intellicare",
    "medicard",
    "philcare",
    "icare",
    "etiqa",
    "avega",
  ]);
  expect(descriptionOf(more)).toMatch(/^Lists 7 HMOs: iCare, .*, PhilCare and 2 more\. Ana/);
  expect(titleFor(from())).toBe("Ana's General Hospital, Pasig City: phone and directions");
  const none = from({ ...missing, phone: null, kind: "infirmary", level: null });
  expect(titleFor(none)).toBe("Ana's General Hospital, Pasig City: address");
  expect(descriptionOf(none)).toBe(
    "Ana's General Hospital is an infirmary in Pasig City, Metro Manila. We do not know yet which HMOs it takes, so ask before you go.",
  );
  expect(descriptionOf(from())).toMatch(
    / is a Level 2 hospital in .* call and ask: \(02\) 8123 4567\.$/,
  );
});

test("a title is at most 60 characters where it can be, and never cuts a name", () => {
  // Only the end goes first, then the town.
  expect(titleFor(from({ name: "SAINT SOMEBODY MEMORIAL HOSPITAL" }))).toBe(
    "Saint Somebody Memorial Hospital, Pasig City",
  );
  expect(titleFor(from({ name: "SAINT SOMEBODY MEMORIAL MEDICAL CENTER" }))).toBe(
    "Saint Somebody Memorial Medical Center, Pasig City",
  );
  expect(titleFor(from({ name: LONG.toUpperCase() }))).toBe(LONG);
  const withListing = from({ name: LONG.toUpperCase() }, ["maxicare"]);
  expect(titleFor(withListing)).toBe(`HMOs at ${LONG}`);
  const short = from({ name: "SAINT SOMEBODY MEMORIAL MEDICAL" }, ["maxicare"]);
  expect(titleFor(short)).toBe("HMOs at Saint Somebody Memorial Medical, Pasig City");
  // A name that is too long on its own stays whole.
  const longer = `${LONG} and the Whole Wide World of Many More Words`;
  expect(titleFor(from({ name: longer.toUpperCase() }))).toBe(longer);
});

test("a title keeps what tells two pages apart, even when it is long", () => {
  const [one, another] = [
    from({ number: 1, name: LONG.toUpperCase(), street: "MOJON," }),
    from({ number: 2, name: LONG.toUpperCase(), street: "ERMITA," }),
  ];
  const titles = titlesOf([one, another]);
  expect(titles.get(1)).toBe(`${LONG}, Mojon, Pasig City`);
  expect(titles.get(2)).toBe(`${LONG}, Ermita, Pasig City`);
  const [first, second] = [
    hospitalFrom({ ...listed, number: 3, name: LONG.toUpperCase() }, [listing("maxicare", 3)]),
    from({ number: 4, name: LONG.toUpperCase(), province: "BATANGAS", region: "REGION IV-A" }),
  ];
  const [listing3, listing4] = [...titlesOf([first, second]).values()];
  expect(listing3).toBe(`HMOs at ${LONG}, Pasig City, Metro Manila`);
  expect(listing4).toBe(`${LONG}, Pasig City, Batangas`);
});

test("no title is the same as that of another page", () => {
  const same = [
    from({ number: 5, name: LONG.toUpperCase() }),
    from({ number: 6, name: LONG.toUpperCase(), province: "BATANGAS", region: "REGION IV-A" }),
    hospitalFrom({ ...listed, number: 7, name: LONG.toUpperCase(), street: "MOJON," }, [
      listing("maxicare", 7),
    ]),
  ];
  const titles = [...titlesOf(same).values()];
  expect(new Set(titles).size).toBe(titles.length);
  expect(titles).not.toContain(LONG);
});

test("the label of a page is short, and tells apart places with the same name", () => {
  const labels = labelsOf([
    from(),
    from({ number: 1, street: "MOJON," }),
    from({ number: 2, name: "OTHER" }),
    from({ number: 3, name: "OTHER", province: "BATANGAS", region: "REGION IV-A" }),
    from({ number: 4, name: "ONE" }),
  ]);
  expect(Object.fromEntries(labels)).toEqual({
    652: "Ana's General Hospital, Ermita, Pasig City",
    1: "Ana's General Hospital, Mojon, Pasig City",
    2: "Other, Pasig City, Metro Manila",
    3: "Other, Pasig City, Batangas",
    4: "One, Pasig City",
  });
});

test("the data for search engines never calls an infirmary a hospital", () => {
  const site = new URL("https://tarcare.com");
  expect(dataOf(from(), site)).toEqual({
    "@context": "https://schema.org",
    "@type": "Hospital",
    name: "Ana's General Hospital",
    url: "https://tarcare.com/hospitals/652/",
    telephone: "+63281234567",
    address: {
      "@type": "PostalAddress",
      streetAddress: "12 Mabini St., Ermita",
      addressLocality: "Pasig City",
      addressRegion: "Metro Manila",
      addressCountry: "PH",
    },
  });
  expect(dataOf(from({ kind: "infirmary", level: null }), site)).toMatchObject({
    "@type": "MedicalOrganization",
  });
  const city = { town: "CEBU CITY", province: "CEBU CITY", region: "REGION VII" };
  const { telephone, address } = dataOf(from({ ...city, phone: null, street: null }), site);
  expect({ telephone, address }).toEqual({
    address: { "@type": "PostalAddress", addressLocality: "Cebu City", addressCountry: "PH" },
  });
});

test("the data has the website of the hospital beside our own page, only when we know it", () => {
  const site = new URL("https://tarcare.com");
  const website = "https://ana.example.com/";
  expect(dataOf(from({ website }), site)).toEqual({ ...dataOf(from(), site), sameAs: website });
  expect(dataOf(from(), site)).not.toHaveProperty("sameAs");
});

test("the data has the map point only of a place with a picture of the map", () => {
  const site = new URL("https://tarcare.com");
  const geo = { "@type": "GeoCoordinates", latitude: 14.5, longitude: 121 };
  expect(dataOf(from(), site, true)).toEqual({ ...dataOf(from(), site), geo });
  expect(JSON.stringify(dataOf(from(), site))).not.toContain("geo");
  expect(JSON.stringify(dataOf(from(missing), site, true))).not.toContain("geo");
  // Schema.org gives a point to a place, and an infirmary is there only an organization.
  const infirmary = from({ kind: "infirmary", level: null });
  expect(dataOf(infirmary, site, true)).toEqual({
    ...dataOf(infirmary, site),
    location: { "@type": "Place", geo },
  });
});

test("the newest day is the last one that anything was checked", () => {
  const [one, two, three] = [listing("avega"), listing("etiqa"), listing("maxicare")];
  expect(
    newestDay([{ ...one, checked: "2026-09-30" }, two, { ...three, checked: "2025-12-31" }]),
  ).toBe("2026-12-22");
  expect(newestDay([])).toBeNull();
});

test("the answer of a page says how many HMOs it lists and when we checked, without claiming more", () => {
  const on = (...days: string[]) =>
    answerOf(
      hospitalFrom(
        listed,
        days.map((checked, i) => ({ ...listing(`hmo${i}`), checked })),
      ),
    );
  const where = "Ana's General Hospital in Pasig City, Metro Manila";
  expect(on("2026-12-05")).toBe(`${where} lists 1 HMO. We last checked on 5 December 2026.`);
  expect(on("2026-12-05", "2026-12-05", "2026-12-05")).toBe(
    `${where} lists 3 HMOs. We last checked on 5 December 2026.`,
  );
  // Not all of them were checked on the newest day.
  expect(on("2026-12-05", "2026-05-03", "2026-12-05")).toBe(
    `${where} lists 3 HMOs. We checked them between 3 May 2026 and 5 December 2026.`,
  );
  // Days are those of Manila, whatever the time zone of the build.
  expect(on("2025-12-31")).toContain("on 31 December 2025.");
  // Not knowing is not a no, and an infirmary is not called a hospital.
  const none = `We do not know yet which HMOs ${where} accepts.`;
  expect(answerOf(from())).toBe(none);
  const infirmary = from({ name: "Ana's Infirmary", kind: "infirmary", level: null });
  expect(answerOf(infirmary)).toBe(none.replace("General Hospital", "Infirmary"));
});

test("tells how much there is in a province, and its highest level", () => {
  const small = { kind: "infirmary", level: null } as const;
  const about = (...places: Partial<ListedPlace>[]) =>
    aboutProvince(
      "Bataan",
      places.map((place) => from(place)),
    );
  expect(about({}, { level: 1, town: "ORANI" }, small)).toBe(
    "We list 2 hospitals and 1 infirmary in Bataan, in 2 cities and towns. The highest level is Level 2: Ana's General Hospital in Pasig City.",
  );
  expect(about({ town: "ERMITA, MANILA" }, { town: "TONDO, MANILA" })).not.toContain("towns");
  expect(about({ level: 3 })).toBe("We list 1 hospital in Bataan. It is Level 3.");
  expect(about(...Array.from({ length: 4 }, () => ({ level: 3 })), { level: 1 })).toBe(
    "We list 5 hospitals in Bataan. 4 of the hospitals are Level 3, the highest level here.",
  );
  expect(about(small, small)).toBe("We list 2 infirmaries in Bataan, and no hospital.");
});

// One degree of latitude is about 111 km, so a hundredth is about 1.1 km.
const at = (number: number, north: number, change: Partial<ListedPlace> = {}) =>
  from({ number, name: `PLACE ${number}`, lat: 14.5 + north, ...change });

test("the hospitals nearby are the nearest ones, nearest first, without itself", () => {
  const here = at(1, 0);
  const every = [here, at(2, 0.05), at(3, 0.01), at(4, -0.03)];
  expect(nearbyHospitals(here, every).map(({ id }) => id)).toEqual([3, 4, 2]);
});

test("it gives the distance of each, in a straight line", () => {
  const here = at(1, 0);
  const [only] = nearbyHospitals(here, [here, at(2, 0.1)]);
  expect(only?.km).toBeCloseTo(11.1, 1);
});

test("at the same distance, the lowest number goes first, whatever the order they came in", () => {
  const here = at(1, 0);
  const others = [at(9, 0.02), at(5, -0.02), at(7, 0.02)];
  expect(nearbyHospitals(here, [here, ...others]).map(({ id }) => id)).toEqual([5, 7, 9]);
  expect(nearbyHospitals(here, [...others.reverse(), here]).map(({ id }) => id)).toEqual([5, 7, 9]);
});

test("at most 5 are given", () => {
  const here = at(1, 0);
  const others = [2, 3, 4, 5, 6, 7, 8].map((number) => at(number, number / 100));
  expect(nearbyHospitals(here, [here, ...others]).map(({ id }) => id)).toEqual([2, 3, 4, 5, 6]);
});

test("an infirmary is never one of them, however near", () => {
  const here = at(1, 0);
  const near = at(2, 0.001, { kind: "infirmary", level: null });
  expect(nearbyHospitals(here, [here, near, at(3, 0.2)]).map(({ id }) => id)).toEqual([3]);
});

test("one that is not on the map is left out", () => {
  const here = at(1, 0);
  expect(nearbyHospitals(here, [here, at(2, 0, missing), at(3, 0.1)]).map(({ id }) => id)).toEqual([
    3,
  ]);
});

test("one beyond the reach of a search is left out, and with none within it there is no list", () => {
  const here = at(1, 0);
  expect(nearbyHospitals(here, [here, at(2, 0.4), at(3, 0.5)]).map(({ id }) => id)).toEqual([2]);
  expect(nearbyHospitals(here, [here, at(3, 0.5)])).toEqual([]);
});

test("a place without a position has none nearby", () => {
  const nowhere = at(1, 0, missing);
  expect(nearbyHospitals(nowhere, [nowhere, at(2, 0.01)])).toEqual([]);
});

test("an infirmary has hospitals nearby too", () => {
  const small = at(1, 0, { kind: "infirmary", level: null });
  expect(nearbyHospitals(small, [small, at(2, 0.01)]).map(({ id }) => id)).toEqual([2]);
});
