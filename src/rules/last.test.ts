import { expect, test } from "vitest";
import { formatSaved, isAnswerTo, readLast, toLast } from "./last.ts";
import { findNearby, type FoundNearby, type Place } from "./nearby.ts";

const at = { lat: 14.56051, lon: 121.07652 };
const now = new Date("2026-12-22T13:40:00Z");
const cubao = {
  ...{ name: "Cubao", area: "Quezon City, Metro Manila", slug: "cubao,quezon-city" },
  kind: "place",
  ...at,
} as const;
const place = (id: number, north: number): Place => ({
  id,
  name: `Place ${id}`,
  kind: "hospital",
  level: 1,
  town: "Manila",
  phone: { show: "(02) 8123 4567", dial: "+63281234567" },
  lat: 14.5 + north,
  lon: 121,
  checked: id === 1 ? null : "2026-12-20",
});
const answer = findNearby(at, [place(1, 0.05), place(2, 0.1), place(3, 0.2)]) as FoundNearby;
const saved = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

test("what is saved comes back, with the nearest ER, what it was for and when", () => {
  const last = readLast(saved(toLast("maxicare", cubao, at, answer, now)));
  expect(last).toMatchObject({
    at: "2026-12-22T13:40:00.000Z",
    hmo: "maxicare",
    spot: { name: "Cubao", area: "Quezon City, Metro Manila", slug: "cubao,quezon-city" },
    answer: { er: { id: 1 }, places: [{ id: 2 }, { id: 3 }] },
  });
});

test("for the position of a phone, distances are whole kilometres from a coarse point", () => {
  const last = toLast("maxicare", "here", at, answer, now);
  expect(JSON.stringify(last)).not.toMatch(/14\.5605|121\.0765/);
  expect(last.answer.er.km).toBe(9);
  expect(last.answer.places.map(({ km }) => km)).toEqual([10, 18]);
  // The same person 700 m away. tools/database/last.test.ts tries to find them from real places.
  const moved = { lat: 14.5649, lon: 121.0755 };
  expect(toLast("maxicare", "here", moved, answer, now)).toEqual(last);
});

test("a name that others share stays marked", () => {
  const last = toLast("maxicare", { ...cubao, shared: 1 }, at, answer, now);
  expect(readLast(saved(last))?.spot).toMatchObject({ name: "Cubao", shared: 1 });
});

test("a search for only the ER saves only the ER", () => {
  const last = toLast(null, "here", at, answer, now);
  expect(last.answer.places).toEqual([]);
  expect(readLast(saved(last))).toEqual(last);
});

const good = toLast("maxicare", cubao, at, answer, now);
test.each([
  null,
  "",
  [],
  {},
  { ...good, at: undefined },
  { ...good, at: "last night" },
  { ...good, hmo: "gone-hmo" },
  { ...good, hmo: undefined },
  { ...good, spot: null },
  { ...good, spot: "there" },
  { ...good, spot: { name: "Cubao" } },
  { ...good, spot: { name: "Cubao", area: "Quezon City" } },
  { ...good, spot: "here" },
  { ...good, answer: null },
  { ...good, answer: { ...answer, er: null } },
  { ...good, answer: { ...answer, places: [{ ...answer.er, checked: "yesterday" }] } },
  { ...good, answer: { covered: false, places: [], er: null, infirmary: null } },
])("does not show broken or older data: %j", (value) => {
  expect(readLast(value)).toBeNull();
});

test("an answer is only for the HMO and the place it was asked for", () => {
  expect(isAnswerTo(good, "maxicare", cubao)).toBe(true);
  expect(isAnswerTo(good, "philcare", cubao)).toBe(false);
  expect(isAnswerTo(good, "maxicare", "here")).toBe(false);
  expect(isAnswerTo(good, "maxicare", { ...cubao, slug: "cubao,cavite", area: "Cavite" })).toBe(
    false,
  );
  expect(isAnswerTo(toLast("maxicare", "here", at, answer, now), "maxicare", cubao)).toBe(false);
});

test("an answer without the hospital they came from is only for others near it", () => {
  const others = { ...cubao, others: true } as const;
  const last = readLast(saved(toLast("maxicare", others, at, answer, now)));
  if (!last) throw new Error("Nothing came back.");
  expect(last.spot).toMatchObject({ name: "Cubao", others: true });
  expect(isAnswerTo(last, "maxicare", others)).toBe(true);
  expect(isAnswerTo(last, "maxicare", cubao)).toBe(false);
  expect(isAnswerTo(last, "maxicare", { typed: "cubao" })).toBe(false);
  expect(isAnswerTo(good, "maxicare", others)).toBe(false);
});

test("every answer has the nearest ER of its place", () => {
  expect(isAnswerTo(good, null, cubao)).toBe(true);
  expect(isAnswerTo(toLast(null, cubao, at, answer, now), "maxicare", cubao)).toBe(false);
});

test("what was typed without a signal is compared by name", () => {
  expect(isAnswerTo(good, "maxicare", { typed: " cubáo" })).toBe(true);
  expect(isAnswerTo(good, "maxicare", { typed: "davao" })).toBe(false);
  expect(isAnswerTo(good, "philcare", { typed: "cubao" })).toBe(false);
  expect(isAnswerTo(toLast(null, "here", at, answer, now), null, { typed: "cubao" })).toBe(false);
});

test("what a link asks for is compared by what the address calls it", () => {
  const link = { typed: "Cubao, Quezon City", slug: "cubao,quezon-city" };
  expect(isAnswerTo(good, "maxicare", link)).toBe(true);
  expect(isAnswerTo(good, "maxicare", { typed: "Cubao", slug: "cubao,carmen" })).toBe(false);
  expect(isAnswerTo(good, "maxicare", { ...link, others: true })).toBe(false);
});

test("says when it was saved, in Manila", () => {
  expect(formatSaved("2026-12-22T13:40:00.000Z", now)).toBe("22 Dec, 9:40\u00a0pm");
  expect(formatSaved("2025-12-22T16:05:00.000Z", now)).toBe("23 Dec 2025, 12:05\u00a0am");
});

test("a search for all hospitals keeps its list, and is no answer for an HMO", () => {
  const last = readLast(saved(toLast("none", cubao, at, answer, now)));
  expect(last?.answer.places).toEqual(answer.places);
  expect(last && isAnswerTo(last, "none", cubao)).toBe(true);
  expect(last && isAnswerTo(last, "maxicare", cubao)).toBe(false);
});
