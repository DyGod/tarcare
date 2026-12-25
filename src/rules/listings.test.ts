import { expect, test } from "vitest";
import { formatDay, readListings } from "./listings.ts";

const good = {
  place: 605,
  hmo: "maxicare",
  source: "website",
  page: "https://example.com/made-up",
  checked: "2026-12-22",
};

test("leaves the year out of a date in this year", () => {
  const now = new Date("2026-12-23T04:00:00Z");
  expect(formatDay("2026-12-22", now)).toBe("22 Dec");
  expect(formatDay("2025-11-03", now)).toBe("3 Nov 2025");
});

test("the year is the one in Manila, 8 hours ahead", () => {
  expect(formatDay("2026-12-22", new Date("2026-12-31T17:00:00Z"))).toBe("22 Dec 2026");
});

test("a page that was built earlier always gives the year", () => {
  expect(formatDay("2026-12-22", null)).toBe("22 Dec 2026");
});

test("accepts a listing from each kind of source", () => {
  const others = ["hmo", "call", "report"].map((source, i) => ({
    ...good,
    place: i,
    source,
    page: null,
  }));
  expect(readListings([good, ...others])).toHaveLength(4);
});

test.each([
  { place: "605" },
  { hmo: "philhealth" },
  { source: "friend" },
  { page: null },
  { page: "javascript:alert(1)" },
  { source: "hmo" },
  { checked: "22 Dec 2026" },
  { checked: "2026-02-30" },
])("refuses a listing with %j", (wrong) => {
  expect(() => readListings([{ ...good, ...wrong }])).toThrow("listing 1");
});

test("refuses a day that has not come yet in Manila", () => {
  const read = (now: string) => () => readListings([good], new Date(now));
  expect(read("2026-12-21T15:59:00Z")).toThrow("listing 1");
  expect(read("2026-12-21T16:00:00Z")).not.toThrow();
});

test("refuses the same place and HMO twice", () => {
  expect(() => readListings([good, { ...good, checked: "2026-12-01" }])).toThrow("listing 2");
  expect(() => readListings({ listings: [good] })).toThrow();
});
