import { expect, test } from "vitest";
import { hospitalFrom } from "./hospital.ts";
import type { ListedPlace } from "./listed.ts";
import { readWebsites, withWebsites } from "./websites.ts";

const place: ListedPlace = {
  number: 659,
  name: "WORLD CITI MEDICAL CENTER",
  kind: "hospital",
  level: 3,
  phone: null,
  street: null,
  town: "QUEZON CITY",
  province: "QUEZON CITY",
  region: "NATIONAL CAPITAL REGION & RIZAL",
  lat: 14.6,
  lon: 121,
  osm: null,
  osmName: null,
  position: "sure",
};
const other = { ...place, number: 660, name: "ANOTHER HOSPITAL" };
const site = {
  number: 659,
  listed: place.name,
  website: "https://www.example.com/quezon?page=1",
  from: "overture",
  checked: "2026-12-28",
};
const now = new Date("2026-12-28T12:00:00+08:00");
const read = (...file: object[]) => readWebsites(file, [place, other], now);

test("only the place with that number gets the website", () => {
  expect(withWebsites([place, other], read(site))).toEqual([
    { ...place, website: site.website },
    other,
  ]);
  const [one, two] = withWebsites([place, other], read(site)).map((all) => hospitalFrom(all, []));
  expect([one?.website, two?.website]).toEqual([site.website, null]);
});

test("stops when the number now belongs to another place", () => {
  expect(() => read({ ...site, listed: "OLD NAME" })).toThrow(
    /^data\/websites.json has 659 as "OLD NAME"/,
  );
  expect(() => read({ ...site, number: 661 })).toThrow("661");
});

test.each([
  { number: "659" },
  { listed: "" },
  { website: "" },
  { website: null },
  { website: "www.example.com" },
  { website: "javascript:alert(1)" },
  { website: "ftp://example.com/" },
  { website: "https://" },
  { website: "https://example.com/two words" },
  // It looks like one site and opens another.
  { website: "https://hospital.ph@example.com/" },
  { from: "Ana" },
  { checked: "28 December 2026" },
  // A later day can only be a typing mistake.
  { checked: "2026-12-29" },
  // The file is public, so nothing else may slip into it.
  { note: "Told by Ana" },
])("refuses a website with %j", (wrong) => {
  expect(() => read(site, { ...site, number: 660, listed: other.name, ...wrong })).toThrow(
    "website 2",
  );
});

test("refuses two websites of one place, and one without its day", () => {
  expect(() => read(site, site)).toThrow("website 2");
  const { checked, ...rest } = site;
  expect(checked).toBeTruthy();
  expect(() => read(rest)).toThrow("website 1");
  expect(() => readWebsites({ websites: [] }, [place], now)).toThrow();
});
