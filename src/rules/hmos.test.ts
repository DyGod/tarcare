import { expect, test } from "vitest";
import { cardOf, choiceOf, hmoOf, HMOS, NO_HMO } from "./hmos.ts";

test("has 8 main HMOs, then the rest by name", () => {
  expect(HMOS.findIndex(({ main }) => !main)).toBe(8);
  const rest = HMOS.slice(8).map(({ name }) => name);
  expect(rest).toEqual(rest.toSorted((a, b) => a.localeCompare(b, "en", { numeric: true })));
  expect(new Set(HMOS.map(({ id }) => id)).size).toBe(HMOS.length);
});

test.each([undefined, null, "", "Maxicare", "philhealth", "toString", 3, ["maxicare"]])(
  "knows no HMO called %j",
  (id) => {
    expect(hmoOf(id)).toBeNull();
  },
);

test("knows an HMO by its id", () => {
  expect(hmoOf("medicard")).toMatchObject({ name: "MediCard" });
});

test("only the main HMOs and having none have a card of their own", () => {
  expect([hmoOf("icare"), NO_HMO, hmoOf("kaiser"), null].map(cardOf)).toEqual([
    "#card-icare",
    "#card-none",
    "#card-other",
    "#card-other",
  ]);
});

test("having no HMO is a choice, but not an HMO", () => {
  expect(choiceOf("none")).toBe(NO_HMO);
  expect(hmoOf("none")).toBeNull();
  expect(choiceOf("medicard")).toBe(hmoOf("medicard"));
  expect(choiceOf("philhealth")).toBeNull();
});
