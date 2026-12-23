import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const file = (path: string) => new URL(path, import.meta.url);
const listed = JSON.parse(readFileSync(file("../../data/places.json"), "utf8")) as {
  number: number;
  position: string;
}[];
const seeded = (...flags: string[]) =>
  [
    ...execFileSync(process.execPath, [file("seed.ts").pathname, ...flags], {
      encoding: "utf8",
    }).matchAll(/VALUES \((\d+),/g),
  ].map(([, id]) => Number(id));
const at = (...positions: string[]) =>
  listed.filter(({ position }) => positions.includes(position)).map(({ number }) => number);

test("leaves out map positions that nobody has checked", () => {
  expect(seeded()).toEqual(at("sure"));
});

test("adds them only when asked", () => {
  expect(seeded("--unchecked")).toEqual(at("sure", "check"));
});
