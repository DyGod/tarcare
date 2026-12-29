import { expect, test } from "vitest";
import { isTap, isTapPage, TAP_PAGES, TAPS } from "./taps.ts";

test("a tap is one of three kinds on one of four kinds of page, and nothing more", () => {
  expect(TAPS).toEqual(["directions", "call", "share"]);
  expect(TAP_PAGES).toEqual(["home", "er", "er-tl", "hospital"]);
  for (const kind of TAPS) for (const page of TAP_PAGES) expect(isTap({ kind, page })).toBe(true);
});

test.each([
  null,
  "call",
  ["call", "home"],
  {},
  { kind: "call" },
  { page: "home" },
  { kind: "report", page: "home" },
  { kind: "call", page: "report" },
  { kind: "call", page: "/hospitals/659/" },
  { kind: "call", page: "Home" },
  { kind: "call", page: 1 },
  { kind: "call", page: "home", place: 659 },
])("%j is no tap", (value) => {
  expect(isTap(value)).toBe(false);
});

test("a page is known by its kind alone", () => {
  expect(isTapPage("er-tl")).toBe(true);
  for (const page of ["", "ER", "hospitals", "/", undefined, 1])
    expect(isTapPage(page)).toBe(false);
});
