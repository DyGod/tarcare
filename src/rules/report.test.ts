import { expect, test } from "vitest";
import { manilaDay, readReport } from "./report.ts";

const TODAY = "2026-12-23";
const good = {
  place: 12,
  hmo: "maxicare",
  accepted: "yes",
  day: "2026-12-22",
  how: "told",
  link: "",
};
const read = (change: object = {}) => readReport({ ...good, ...change }, TODAY);

test("keeps only the fields of the form", () => {
  expect(read({ name: "Ana", ip: "1.2.3.4", came: "2020-01-01", id: 1 })).toEqual({
    report: { ...good, accepted: true, link: null },
  });
  expect(read({ accepted: "no" })).toMatchObject({ report: { accepted: false } });
});

test.each([
  ["place", [undefined, null, "12", 0, -1, 1.5, NaN, 1e300, {}]],
  ["hmo", [undefined, "", "gone-hmo", "Maxicare", "__proto__", ["maxicare"]]],
  ["accepted", [undefined, "", true, "maybe", "YES"]],
  ["day", [undefined, "", "2026-12-24", "2025-12-22", "2026-02-30", "22/12/2026", 20261222]],
  ["how", [undefined, "", "toString", "__proto__", "guess", 1]],
])("says what is wrong with %s, and with nothing else", (field, wrong) => {
  for (const value of wrong)
    expect(read({ [field]: value }), JSON.stringify(value)).toEqual({
      problems: { [field]: expect.any(String) as string },
    });
});

test.each([null, undefined, "", 7, [], "maxicare"])("names every missing field of %j", (sent) => {
  const answer = readReport(sent, TODAY);
  expect(Object.keys("problems" in answer ? answer.problems : {})).toEqual([
    "place",
    "hmo",
    "accepted",
    "day",
    "how",
  ]);
});

test("takes a day from today back to a year ago", () => {
  for (const day of [TODAY, "2025-12-23"]) expect(read({ day })).toHaveProperty("report.day", day);
});

test.each([
  ["  https://example.com/hmos?page=2#list ", "https://example.com/hmos?page=2#list"],
  ["HTTP://Example.com", "http://example.com/"],
  ["www.example.com/hmos", "https://www.example.com/hmos"],
  ['https://example.com/"><script>', "https://example.com/%22%3E%3Cscript%3E"],
  // Not escaped, so the link is never safe inside HTML.
  ["https://example.com/o'brien", "https://example.com/o'brien"],
  ["", null],
  ["   ", null],
  [undefined, null],
])("keeps the link %j as %j", (link, kept) => {
  expect(read({ link })).toHaveProperty("report.link", kept);
});

test.each([
  "javascript:alert(1)",
  "java\nscript:alert(1)",
  "javascript://example.com/%0aalert(1)",
  "data:text/html,<script>alert(1)</script>",
  "ftp://example.com/list",
  "mailto:someone@example.com",
  "https://example.com@elsewhere.com/",
  "https://",
  "not a link",
  "http://localhost/admin",
  `https://example.com/${"a".repeat(500)}`,
  7,
  ["https://example.com"],
])("refuses the link %j", (link) => {
  expect(read({ link })).toEqual({ problems: { link: expect.any(String) as string } });
});

test("the day is the one in Manila", () => {
  expect(manilaDay(new Date("2026-12-22T15:59:00Z"))).toBe("2026-12-22");
  expect(manilaDay(new Date("2026-12-22T16:00:00Z"))).toBe("2026-12-23");
});
