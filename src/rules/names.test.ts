import { expect, test } from "vitest";
import { readableName } from "./names.ts";

test.each([
  ["NORTH CALOOCAN DOCTORS HOSPITAL, INC.", "North Caloocan Doctors Hospital"],
  ["PERPETUAL SUCCOUR HOSPITAL OF CEBU, INC.", "Perpetual Succour Hospital of Cebu"],
  ["SOFRONIO ESPAÑOLA DISTRICT HOSPITAL", "Sofronio Española District Hospital"],
  ["JUAN M. ALBERTO MEMORIAL DISTRICT HOSPITAL", "Juan M. Alberto Memorial District Hospital"],
  ["BERNARDINO GENERAL HOSPITAL II", "Bernardino General Hospital II"],
  ["UP-PHILIPPINE GENERAL HOSPITAL", "UP-Philippine General Hospital"],
  ["LUCENA MMG GENERAL HOSPITAL", "Lucena MMG General Hospital"],
  ["MALITA WOMEN'S CENTER (FORMERLY: MALITA)", "Malita Women's Center (Formerly: Malita)"],
])("%s", (listed, shown) => {
  expect(readableName(listed)).toBe(shown);
});
