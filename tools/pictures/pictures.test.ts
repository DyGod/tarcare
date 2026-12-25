import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { hospitals } from "../../src/data/hospitals.ts";
import { LOOK, pictureFor, pictureOf, withoutPicture } from "../../src/data/pictures.ts";

const checked = hospitals.filter(({ isSure }) => isSure);
const [one, two] = checked;
if (!one?.at || !two) throw new Error("There are no checked places.");
const { lat, lon } = one.at;
const moved = { ...one, at: { lat, lon: lon + 0.001 } };

function withFolder(files: (string | null)[], look: (folder: string) => void) {
  const folder = mkdtempSync(join(tmpdir(), "pictures-"));
  try {
    for (const file of files) writeFileSync(join(folder, String(file)), "");
    look(folder);
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test("only a place whose position is checked gets a picture", () => {
  for (const hospital of hospitals)
    expect(pictureFor(hospital) !== null, String(hospital.id)).toBe(hospital.isSure);
  expect(new Set(checked.map((hospital) => pictureFor(hospital))).size).toBe(checked.length);
});

test("a picture has another name for another position or look, and not for another phone", () => {
  const names = [
    pictureFor(one),
    pictureFor(moved),
    pictureFor({ ...one, at: { lat: lat + 0.001, lon } }),
    pictureFor(one, { ...LOOK, height: LOOK.height + 1 }),
    pictureFor(one, { ...LOOK, mapDay: "2027-01-01" }),
    pictureFor(one, { ...LOOK, layers: LOOK.layers.slice(1) }),
  ];
  expect(new Set(names).size).toBe(names.length);
  expect(pictureFor({ ...one, ...{ phone: null } })).toBe(names[0]);
  // The number comes first, so that a person can find one in the folder.
  expect(names[0]).toMatch(new RegExp(`^${one.id}-[0-9a-f]{12}\\.webp$`));
});

test("a page shows the picture of its place as it is now, and never an old one", () => {
  withFolder([pictureFor(one)], (folder) => {
    expect(pictureOf(one, folder)).toBe(pictureFor(one));
    expect(pictureOf(moved, folder)).toBeNull();
    expect(pictureOf(two, folder)).toBeNull();
    // Nobody is sure of it any more.
    expect(pictureOf({ ...one, isSure: false }, folder)).toBeNull();
    expect(pictureOf(one, join(folder, "gone"))).toBeNull();
  });
});

test("a checked place without its picture of now is missed, and an unchecked one never", () => {
  withFolder(
    checked.map((hospital) => pictureFor(hospital)),
    (folder) => {
      expect(withoutPicture(hospitals, folder)).toEqual([]);
      const changed = hospitals.map((hospital) => (hospital.id === one.id ? moved : hospital));
      expect(withoutPicture(changed, folder)).toEqual([moved]);
    },
  );
});

test("the tip of the pin is on the place", () => {
  const { height, draw } = LOOK.images.pin;
  const [, tip] = /^<path d="M22 (\d+)C[^>]* paint-order="stroke"/.exec(draw) ?? [];
  expect(LOOK.layers.at(-1)).toMatchObject({
    layout: { "icon-image": "pin", "icon-offset": [0, height / 2 - Number(tip)] },
  });
});
