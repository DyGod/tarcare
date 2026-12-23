import { expect, test } from "vitest";
import { keepNumbers } from "./numbers.ts";

const place = (number: number, name: string, town = "PASIG CITY") => ({
  number,
  name,
  town,
  province: "PASIG CITY",
});

test("a place keeps its number, because its page has it in the address", () => {
  const before = [place(1, "A"), place(2, "B"), place(3, "C"), place(4, "C"), place(9, "D")];
  // PhilHealth counts again from 1, with two new places and one gone.
  const listed = ["NEW", "A", "C", "C", "D", "NEWER"].map((name, i) => place(i + 1, name));
  expect(keepNumbers(listed, before).map(({ number, name }) => [name, number])).toEqual([
    ["NEW", 10],
    ["A", 1],
    ["C", 3],
    ["C", 4],
    ["D", 9],
    ["NEWER", 11],
  ]);
});

test("the same name in another town is another place", () => {
  expect(keepNumbers([place(1, "A", "TANAY")], [place(1, "A")])[0]?.number).toBe(2);
});
