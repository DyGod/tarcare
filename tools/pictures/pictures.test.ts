import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  LOOK,
  over,
  pictureFor,
  pictureOf,
  sharedOf,
  withoutPicture,
} from "../../src/data/pictures.ts";
import { hospitals } from "../../src/data/this-site.ts";

const checked = hospitals.filter(({ isSure }) => isSure);
const [one, two] = checked;
if (!one?.at || !two) throw new Error("There are no checked places.");
const { lat, lon } = one.at;
const moved = { ...one, at: { lat, lon: lon + 0.001 } };

function withFolder(files: (string | null)[], look: (folder: string) => void) {
  const folder = mkdtempSync(join(tmpdir(), "pictures-"));
  try {
    for (const file of files)
      for (const one of [String(file), sharedOf(String(file))])
        writeFileSync(join(folder, one), "");
    look(folder);
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test("only a place whose position is checked gets a picture", () => {
  for (const hospital of hospitals)
    expect(pictureFor(hospital, hospitals) !== null, String(hospital.id)).toBe(hospital.isSure);
  expect(new Set(checked.map((hospital) => pictureFor(hospital, hospitals))).size).toBe(
    checked.length,
  );
});

test("a picture has another name for another position or look, and not for another phone", () => {
  const names = [
    pictureFor(one, hospitals),
    pictureFor(moved, hospitals),
    pictureFor({ ...one, at: { lat: lat + 0.001, lon } }, hospitals),
    pictureFor(one, []),
    pictureFor(one, hospitals, { ...LOOK, height: LOOK.height + 1 }),
    pictureFor(one, hospitals, { ...LOOK, mapDay: "2027-01-01" }),
    pictureFor(one, hospitals, { ...LOOK, inside: LOOK.inside.slice(1) }),
  ];
  expect(new Set(names).size).toBe(names.length);
  expect(pictureFor({ ...one, ...{ phone: null } }, hospitals)).toBe(names[0]);
  // The number comes first, so that a person can find one in the folder.
  expect(names[0]).toMatch(new RegExp(`^${one.id}-[0-9a-f]{12}\\.webp$`));
});

test("a page shows the picture of its place as it is now, and never an old one", () => {
  withFolder([pictureFor(one, hospitals)], (folder) => {
    expect(pictureOf(one, hospitals, folder)).toBe(pictureFor(one, hospitals));
    expect(pictureOf(moved, hospitals, folder)).toBeNull();
    expect(pictureOf(two, hospitals, folder)).toBeNull();
    // Nobody is sure of it any more.
    expect(pictureOf({ ...one, isSure: false }, hospitals, folder)).toBeNull();
    expect(pictureOf(one, hospitals, join(folder, "gone"))).toBeNull();
    rmSync(join(folder, sharedOf(String(pictureFor(one, hospitals)))));
    expect(pictureOf(one, hospitals, folder)).toBeNull();
  });
});

test("a checked place without its picture of now is missed, and an unchecked one never", () => {
  withFolder(
    checked.map((hospital) => pictureFor(hospital, hospitals)),
    (folder) => {
      expect(withoutPicture(hospitals, folder)).toEqual([]);
      const changed = hospitals.map((hospital) => (hospital.id === one.id ? moved : hospital));
      expect(withoutPicture(changed, folder)).toEqual([moved]);
    },
  );
});

test("the tip of a pin is on its spot", () => {
  const drawn = over({ main: { x: 900, y: 400 }, other: null }, { x: 1000, y: 450 });
  const [, left, top, size] = /translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)/.exec(drawn) ?? [];
  // Where the path of the pin has its tip.
  expect(drawn).toContain('d="M22 50C');
  expect(Number(left) + 22 * Number(size)).toBeCloseTo(900);
  expect(Number(top) + 50 * Number(size)).toBeCloseTo(400);
});
