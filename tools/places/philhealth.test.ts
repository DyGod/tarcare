import { expect, test } from "vitest";
import { readHospitalTable, type Word } from "./philhealth.ts";

const line = (page: number, top: number, cells: [number, string][]): Word[] =>
  cells.map(([left, text]) => ({ page, top, left, text }));

const headings = [
  ...line(1, 80, [
    [12, "REGION"],
    [40, "V"],
  ]),
  ...line(1, 90, [[12, "ALBAY"]]),
];

test("reads a row under its region and province", () => {
  const rows = readHospitalTable([
    ...headings,
    ...line(1, 115, [
      [17, "1022"],
      [36, "DARAGA"],
      [67, "DOCTORS'"],
      [102, "HOSPITAL"],
      [271, "83"],
      [291, "LEVEL"],
      [312, "2"],
      [325, "09177002950"],
      [609, "RIZAL"],
      [628, "ST.,"],
      [799, "DARAGA"],
      [829, "(LOCSIN)"],
      [934, "12/31/2026"],
      [984, "P"],
    ]),
  ]);
  expect(rows).toEqual([
    {
      number: 1022,
      name: "DARAGA DOCTORS' HOSPITAL",
      kind: "hospital",
      level: 2,
      owner: "private",
      phone: "09177002950",
      street: "RIZAL ST.,",
      town: "DARAGA (LOCSIN)",
      province: "ALBAY",
      region: "REGION V",
    },
  ]);
});

test("joins a name that wraps above and below its row", () => {
  const rows = readHospitalTable([
    ...headings,
    ...line(1, 111, [
      [36, "FIRST"],
      [60, "PART"],
    ]),
    ...line(1, 115, [
      [17, "1"],
      [271, "10"],
      [289, "INF/DISP"],
      [799, "TIWI"],
      [984, "G"],
    ]),
    ...line(1, 119, [
      [36, "LAST"],
      [60, "PART"],
    ]),
    ...line(1, 140, [
      [17, "2"],
      [36, "OTHER"],
      [291, "LEVEL"],
      [312, "1"],
      [799, "TIWI"],
      [984, "G"],
    ]),
  ]);
  expect(rows.map((r) => r.name)).toEqual(["FIRST PART LAST PART", "OTHER"]);
  expect(rows[0]).toMatchObject({ kind: "infirmary", level: null, owner: "government" });
});

test("carries the province over to the next page", () => {
  const rows = readHospitalTable([
    ...headings,
    ...line(2, 93, [
      [17, "3"],
      [36, "NEXT"],
      [291, "LEVEL"],
      [312, "3"],
      [799, "LEGAZPI"],
      [984, "P"],
    ]),
  ]);
  expect(rows[0]).toMatchObject({ province: "ALBAY", region: "REGION V" });
});
