import { expect, test } from "vitest";
import { words } from "./words.ts";

test("spells out short forms and drops accents and signs", () => {
  expect(words("STA. ROSA MED. CTR.")).toEqual(["SANTA", "ROSA", "MEDICAL", "CENTER"]);
  expect(words("Dr. Peñafrancia St. Luke's")).toEqual(["DOCTOR", "PENAFRANCIA", "SAINT", "LUKES"]);
});
