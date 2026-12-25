import { describe, expect, test } from "vitest";
import { distanceKm } from "./distance.ts";
import { moved, pixelsFrom, touch, type Box } from "./frame.ts";
import { looksAt, type Look, type Measured } from "./look.ts";
import type { NearbyPlace } from "./nearby.ts";
import { pinsFor, type Pin } from "./pins.ts";

const you = { lat: 14.56, lon: 121.08 };
const place = (id: number, lat: number, lon: number): NearbyPlace => ({
  id,
  name: `Place ${id}`,
  kind: "hospital",
  level: 2,
  town: "Pasig",
  lat,
  lon,
  phone: null,
  checked: null,
  km: distanceKm(you, { lat, lon }),
});
// On every side of the person, two of them at one position, and the ER closer than the last.
const around = [
  place(1, 14.565, 121.07),
  place(2, 14.55, 121.09),
  place(3, 14.55, 121.09),
  place(4, 14.6, 121.1),
  place(5, 14.4, 120.95),
];
const pins = pinsFor(around, { er: place(9, 14.575, 121.095), infirmary: null });
const map = looksAt(you, pins);

// As the page has them on a screen of this size, with the buttons of the map on the right.
const measured = (width: number, height: number, change: Partial<Measured> = {}): Measured => ({
  room: { left: 0, top: 0, right: width, bottom: height },
  taken: [
    { left: width - 56, top: 8, right: width - 8, bottom: 56 },
    { left: width - 56, top: 64, right: width - 8, bottom: 160 },
  ].filter(({ bottom }) => bottom <= height),
  rem: 16,
  word: { width: 34, height: 20 },
  pins: pins.map(({ isEr }) => (isEr ? { width: 60, height: 38 } : { width: 34, height: 34 })),
  ...change,
});

// Where a pin stands on the screen, as the library puts it there with what standOf() says.
function boxOf(pin: Pin, look: Pick<Look, "around" | "zoom" | "x" | "y">, on: Measured): Box {
  const { corner, rise } = map.standOf(pin);
  const { width, height } = on.pins[pins.indexOf(pin)] ?? { width: 0, height: 0 };
  const { x, y } = pixelsFrom(look.around, pin.place, look.zoom);
  const left = corner.endsWith("left") ? 0 : -width;
  const top = (corner.startsWith("top") ? 0 : -height) + rise * on.rem;
  return moved({ left, top, right: left + width, bottom: top + height }, look.x + x, look.y + y);
}
const dotOf = ({ x, y }: Look, { rem }: Measured) => {
  const half = 0.75 * rem;
  return { left: x - half, top: y - half, right: x + half, bottom: y + half };
};
const isFree = (box: Box, { room, taken }: Measured) =>
  box.left >= room.left &&
  box.top >= room.top &&
  box.right <= room.right &&
  box.bottom <= room.bottom &&
  !taken.some((one) => touch(one, box));

describe.each([
  ["a phone", measured(360, 480)],
  ["a phone with large text", measured(390, 500, { rem: 32, word: { width: 68, height: 40 } })],
  ["a phone on its side", measured(740, 230)],
  ["a wide window beside the list", measured(1280, 800, { room: roomBeside(400) })],
  // Most of a small map can be under the nearest ER.
  ["what is left under the nearest ER", measured(360, 480, { room: roomUnder(330) })],
])("on %s", (_, on) => {
  test.each(pins.map((pin) => [pin.place.id, pin] as const))(
    "hospital %i shows with the person and the word, and nothing covers another",
    (_id, pin) => {
      const look = map.lookAt(pin, on, 12);
      expect(look.around).toBe(you);
      if (!look.word) throw new Error("There is room for the word.");
      const [mark, dot, word] = [
        boxOf(pin, look, on),
        dotOf(look, on),
        moved(look.word, look.x, look.y),
      ];
      for (const box of [mark, dot, word]) expect(isFree(box, on)).toBe(true);
      expect(touch(mark, dot)).toBe(false);
      expect(touch(mark, word)).toBe(false);
    },
  );
});

function roomBeside(left: number): Box {
  return { left, top: 0, right: 1280, bottom: 800 };
}
function roomUnder(top: number): Box {
  return { left: 0, top, right: 360, bottom: 480 };
}

test("without a choice, the ER and the nearest show, and no other pin is under a button", () => {
  const on = measured(360, 480);
  const look = map.lookAt(null, on, 12);
  const [first, er] = [pins[0], pins.find(({ isEr }) => isEr)];
  if (!first || !er) throw new Error("Both are there.");
  for (const pin of [first, er]) expect(isFree(boxOf(pin, look, on), on)).toBe(true);
  for (const pin of pins)
    expect(on.taken.filter((one) => touch(one, boxOf(pin, look, on)))).toEqual([]);
});

test("a chosen hospital shows with the nearest ER, and without it when they do not fit", () => {
  const [, , , fourth] = pins;
  const er = pins.find(({ isEr }) => isEr);
  if (!fourth || !er) throw new Error("Both are there.");
  const isErFree = (on: Measured) =>
    isFree(boxOf(er, map.lookAt(fourth, on, 12), on), on) &&
    isFree(boxOf(fourth, map.lookAt(fourth, on, 12), on), on);
  expect(isErFree(measured(360, 480))).toBe(true);
  // With nothing to spare, the one that was chosen is what counts.
  const low = measured(200, 100);
  const look = map.lookAt(fourth, low, 12);
  expect(isFree(boxOf(fourth, look, low), low)).toBe(true);
});

test("a pin never stands on the person, however far away the map is", () => {
  const on = measured(360, 480);
  for (const pin of pins)
    for (let zoom = 5; zoom <= 18; zoom += 0.5) {
      const { left, top, right, bottom } = boxOf(pin, { around: you, zoom, x: 0, y: 0 }, on);
      expect(left < 0 && right > 0 && top < 0 && bottom > 0).toBe(false);
    }
});

test("without room for the person too, the hospital shows, or else the nearest ER", () => {
  const on = measured(360, 52);
  const [first] = pins;
  const er = pins.find(({ isEr }) => isEr);
  if (!first || !er) throw new Error("Both are there.");
  for (const [chosen, shown] of [
    [first, first],
    [null, er],
  ] as const) {
    const look = map.lookAt(chosen, on, 12);
    expect(look).toMatchObject({ around: shown.place, word: null });
    expect(isFree(boxOf(shown, look, on), on)).toBe(true);
  }
});

test("a hospital that does not fit goes in the middle of what the buttons leave, as close as now", () => {
  const [first] = pins;
  if (!first) throw new Error("There is one.");
  const taken = [{ left: 304, top: 2, right: 352, bottom: 28 }];
  const on = measured(360, 30, { taken });
  const look = map.lookAt(first, on, 13.4);
  expect(look).toMatchObject({ around: first.place, zoom: 13.4, word: null });
  const { left, right, top, bottom } = boxOf(first, look, on);
  expect([(left + right) / 2, (top + bottom) / 2]).toEqual([152, 15]);
  // Also when the map has no buttons.
  const { x, y } = map.lookAt(first, { ...on, taken: [] }, 13.4);
  expect([Number.isFinite(x), Number.isFinite(y)]).toEqual([true, true]);
});

test.each([
  ["north-west", 14.5601, 121.0799],
  ["north-east", 14.5601, 121.0801],
  ["south-west", 14.5599, 121.0799],
  ["south-east", 14.5599, 121.0801],
])("a hospital right beside the person, to the %s, keeps clear of the word", (_, lat, lon) => {
  const er = place(1, lat, lon);
  const [only, ...others] = pinsFor([er], { er, infirmary: null });
  if (!only || others.length) throw new Error("There is one.");
  const { width, height } = { width: 60, height: 38 };
  // As long as the name of a place that was typed.
  const on = measured(360, 480, { word: { width: 120, height: 20 }, pins: [{ width, height }] });
  const beside = looksAt(you, [only]);
  for (const chosen of [only, null]) {
    const { zoom, word } = beside.lookAt(chosen, on, 12);
    const { x, y } = pixelsFrom(you, er, zoom);
    const { corner } = beside.standOf(only);
    const [left, top] = [
      corner.endsWith("left") ? x : x - width,
      corner.startsWith("top") ? y : y - height,
    ];
    if (!word) throw new Error("There is room for the word.");
    expect(touch(word, { left, top, right: left + width, bottom: top + height })).toBe(false);
  }
});

test("on a map that the person moved, the word goes where the fewest pins are", () => {
  const on = measured(360, 480);
  const covered = (word: Box, zoom: number) =>
    pins.filter((pin) => touch(word, boxOf(pin, { around: you, zoom, x: 0, y: 0 }, on))).length;
  // Far away, all pins are around the person. Closer by, there is a side without any.
  expect(covered(map.wordAt(14, on), 14)).toBe(0);
  const beside = looksAt(
    you,
    pinsFor([place(1, 14.5599, 121.0801)], { er: place(1, 14.5599, 121.0801), infirmary: null }),
  );
  const word = beside.wordAt(12, { ...on, pins: [{ width: 60, height: 38 }] });
  // That pin is under the person on the right, where the word goes when it can.
  expect(word.right <= 0 || word.bottom <= 0).toBe(true);
});

test("a pin is clear when all of it is in view and no button is on it", () => {
  const on = measured(360, 480);
  const [first] = pins;
  if (!first) throw new Error("There is one.");
  // It stands to the left of its place and over it.
  expect(map.standOf(first)).toEqual({ corner: "bottom-right", rise: -0 });
  expect(map.isClear(first, { x: 34, y: 34 }, on)).toBe(true);
  expect(map.isClear(first, { x: 33, y: 34 }, on)).toBe(false);
  expect(map.isClear(first, { x: 34, y: 33 }, on)).toBe(false);
  expect(map.isClear(first, { x: 320, y: 50 }, on)).toBe(false);
  expect(map.isClear(first, { x: 320, y: 481 }, on)).toBe(false);
});

test("pins at one position stand on top of each other, away from the person", () => {
  const [, second, third] = pins;
  if (!second || !third) throw new Error("Both are there.");
  expect(map.standOf(second)).toEqual({ corner: "top-left", rise: 0 });
  expect(map.standOf(third)).toEqual({ corner: "top-left", rise: 2.375 });
});
