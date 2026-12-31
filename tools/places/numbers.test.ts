import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { everyPlace } from "../../src/data/places.ts";
import { keepNumbers, lineOf, readDecisions } from "./numbers.ts";

const place = (number: number, name: string, street = "MAIN ST.", town = "PASIG CITY") => ({
  ...{ number, name, street, town },
  province: "PASIG CITY",
});
const numbersOf = (places: { number: number; name: string }[]) =>
  Object.fromEntries(places.map(({ number, name }) => [name, number]));

test("a place keeps its number, because its page has it in the address", () => {
  const before = [place(1, "A"), place(2, "B"), place(9, "C")];
  // PhilHealth counts again from 1, and writes one street in another way.
  const listed = [place(1, "NEW"), place(2, "A"), place(3, "B", "MAIN STREET"), place(4, "C")];
  const { places, fresh, lost } = keepNumbers(listed, before, []);
  expect(numbersOf(places)).toEqual({ NEW: 10, A: 1, B: 2, C: 9 });
  expect([fresh.map(({ name }) => name), lost]).toEqual([["NEW"], []]);
});

test("the same name in another town is another place", () => {
  const { fresh, lost } = keepNumbers(
    [place(1, "A", "MAIN ST.", "TANAY")],
    [place(1, "A"), place(2, "B")],
    [],
  );
  expect([fresh.length, lost.map(({ number }) => number)]).toEqual([1, [1, 2]]);
});

test("two buildings of one hospital never change numbers with each other", () => {
  const [north, south] = [place(1, "A", "NORTH ST."), place(2, "A", "SOUTH ST.")];
  const numbers = (...listed: (typeof north)[]) => {
    const { places, lost } = keepNumbers(listed, [north, south], []);
    return { streets: places.map(({ number, street }) => [street, number]), lost: lost.length };
  };
  const streets = Object.entries({ "SOUTH ST.": 2, "NORTH ST.": 1 });
  expect(numbers(south, north)).toEqual({ streets, lost: 0 });
  // It could be either of the two, or a third one next to it.
  expect(numbers(place(1, "A", "WEST ST.")).lost).toBe(2);
  expect(numbers(south, place(1, "A", "WEST ST.")).lost).toBe(1);
});

test("a person says which place a number goes on with, or that it is gone", () => {
  const before = [place(1, "A"), place(2, "B"), place(3, "C")];
  const listed = [place(1, "A HOSPITAL"), place(2, "NEW"), place(3, "B")];
  const open = keepNumbers(listed, before, []);
  expect(open.lost.map(({ number }) => number)).toEqual([1, 3]);
  const decisions = [
    { number: 1, listed: "A", now: lineOf(place(1, "A HOSPITAL")) },
    { number: 3, listed: "C", now: null },
  ];
  const { places, lost } = keepNumbers(listed, before, decisions);
  expect(numbersOf(places)).toEqual({ "A HOSPITAL": 1, B: 2, NEW: 4 });
  expect(lost).toEqual([]);
  // It was about another place.
  const old = [{ number: 3, listed: "Z", now: null }];
  expect(keepNumbers(listed, before, old).lost).toHaveLength(2);
});

test("what a person decided goes before a name that looks the same", () => {
  const before = [place(1, "A", "NORTH ST."), place(2, "A ANNEX", "SOUTH ST.")];
  // The first building closed, and the annex took its name.
  const listed = [place(1, "A", "SOUTH ST.")];
  const decisions = [
    { number: 1, listed: "A", now: null },
    { number: 2, listed: "A ANNEX", now: lineOf(place(1, "A", "SOUTH ST.")) },
  ];
  const { places, lost } = keepNumbers(listed, before, decisions);
  expect([numbersOf(places), lost]).toEqual([{ A: 2 }, []]);
  // Without the annex, it is a new place that only has the name of the one that closed.
  expect(numbersOf(keepNumbers(listed, before.slice(0, 1), decisions.slice(0, 1)).places)).toEqual({
    A: 2,
  });
  // The next list says the same, and the decisions are still there.
  expect(numbersOf(keepNumbers(listed, places, decisions).places)).toEqual({ A: 2 });
});

test("the number of a place that is gone is never used again, except for that place", () => {
  const gone = { number: 7, listed: "GONE", now: null };
  const before = [place(1, "A")];
  const listed = [place(1, "A"), place(2, "NEW")];
  expect(numbersOf(keepNumbers(listed, before, [gone]).places)).toEqual({ A: 1, NEW: 8 });
  const back = { ...gone, now: lineOf(place(2, "NEW")) };
  expect(numbersOf(keepNumbers(listed, before, [back]).places)).toEqual({ A: 1, NEW: 7 });
});

test("a place that PhilHealth does not list keeps its number, also when it is listed later", () => {
  const others = [place(2, "B"), place(3, "C")].map((one) => ({ ...one, isOther: true as const }));
  const { places, lost, found } = keepNumbers(
    [place(1, "NEW"), place(2, "C"), place(3, "A")],
    [place(1, "A"), ...others],
    [],
  );
  expect(numbersOf(places)).toEqual({ NEW: 4, C: 3, A: 1 });
  expect([lost, found]).toEqual([[], [3]]);
});

test("the list we have now can be told apart, and keeps every number", () => {
  const places = everyPlace();
  const { fresh, lost, places: kept } = keepNumbers([...places].reverse(), places, []);
  expect([fresh, lost]).toEqual([[], []]);
  expect(kept.reverse()).toEqual(places);
  const file = new URL("../../data/place-numbers.json", import.meta.url);
  const retired = readDecisions(JSON.parse(readFileSync(file, "utf8"))).filter(
    ({ now }) => now === null,
  );
  const used = new Set(places.map(({ number }) => number));
  expect(retired.filter(({ number }) => used.has(number))).toEqual([]);
});

test("a file of decisions that is damaged stops everything", () => {
  const one = { number: 1, listed: "A", now: null };
  expect(readDecisions([one])).toEqual([one]);
  for (const file of [{}, [{ ...one, now: undefined }], [{ ...one, number: "1" }], [one, one]])
    expect(() => readDecisions(file)).toThrow("data/place-numbers.json");
});
