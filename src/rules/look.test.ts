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
// Only these, the nearest first, which is the ER.
function only(...at: [lat: number, lon: number][]) {
  const [er, ...rest] = at.map(([lat, lon], i) => place(i + 1, lat, lon));
  if (!er) throw new Error("There is one.");
  const all = pinsFor([er, ...rest], { er, infirmary: null });
  return { pins: all, map: looksAt(you, all) };
}

// As long as the name of a place that was typed.
const LONG_WORD = { width: 120, height: 20 };

// As the page has them on a screen of this size, with the buttons of the map on the right.
const measured = (width: number, height: number, change: Partial<Measured> = {}): Measured => ({
  room: { left: 0, top: 0, right: width, bottom: height },
  taken: [
    { left: width - 56, top: 8, right: width - 8, bottom: 56 },
    { left: width - 56, top: 64, right: width - 8, bottom: 160 },
  ].filter(({ bottom }) => bottom <= height),
  rem: 16,
  word: { width: 34, height: 20 },
  pins: sizesOf(pins),
  ...change,
});
const sizesOf = (all: Pin[]) =>
  all.map(({ isEr }) => (isEr ? { width: 60, height: 38 } : { width: 34, height: 34 }));

// Where a pin stands on the screen, as the library puts it there with what standOf() says.
function boxOf(
  pin: Pin,
  look: Pick<Look, "around" | "zoom" | "x" | "y">,
  on: Measured,
  of = { pins, map },
): Box {
  const { corner, rise } = of.map.standOf(pin);
  const { width, height } = on.pins[of.pins.indexOf(pin)] ?? { width: 0, height: 0 };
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
      expect(touch(word, dot)).toBe(false);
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

test.each([
  ["around the person", { pins, map }],
  ["to the right", only([14.565, 121.09], [14.56, 121.105], [14.575, 121.105])],
  // One of these is clear of the buttons only when the map shows fewer of the near ones.
  [
    "close together",
    only(
      [14.558, 121.083],
      [14.564, 121.079],
      [14.565, 121.081],
      [14.566, 121.08],
      [14.554, 121.079],
      [14.565, 121.084],
      [14.565, 121.074],
    ),
  ],
])(
  "without a choice, the ER and the nearest show, and no other pin %s is under a button",
  (_, of) => {
    const on = measured(360, 480, { word: LONG_WORD, pins: sizesOf(of.pins) });
    const look = of.map.lookAt(null, on, 12);
    const [first, er] = [of.pins[0], of.pins.find(({ isEr }) => isEr)];
    if (!first || !er) throw new Error("Both are there.");
    for (const pin of [first, er]) expect(isFree(boxOf(pin, look, on, of), on)).toBe(true);
    for (const pin of of.pins)
      expect(on.taken.filter((one) => touch(one, boxOf(pin, look, on, of)))).toEqual([]);
  },
);

test("a chosen hospital shows with the nearest ER, and without it when they do not fit", () => {
  // They are on two sides of the person.
  const fifth = pins[4];
  const er = pins.find(({ isEr }) => isEr);
  if (!fifth || !er) throw new Error("Both are there.");
  const high = measured(360, 480);
  const both = map.lookAt(fifth, high, 12);
  for (const pin of [fifth, er]) expect(isFree(boxOf(pin, both, high), high)).toBe(true);
  const low = measured(360, 75);
  const one = map.lookAt(fifth, low, 12);
  expect(one.around).toBe(you);
  for (const box of [boxOf(fifth, one, low), dotOf(one, low)]) expect(isFree(box, low)).toBe(true);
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
  const on = measured(150, 52, { taken: [{ left: 94, top: 2, right: 142, bottom: 50 }] });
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
  const room = { left: 100, top: 40, right: 360, bottom: 70 };
  const on = measured(360, 70, { room, taken: [{ left: 304, top: 42, right: 352, bottom: 68 }] });
  const look = map.lookAt(first, on, 13.4);
  expect(look).toMatchObject({ around: first.place, zoom: 13.4, word: null });
  const { left, right, top, bottom } = boxOf(first, look, on);
  expect([(left + right) / 2, (top + bottom) / 2]).toEqual([202, 55]);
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
  const of = only([lat, lon]);
  const [hospital] = of.pins;
  if (!hospital) throw new Error("There is one.");
  const on = measured(360, 480, { word: LONG_WORD, pins: sizesOf(of.pins) });
  for (const chosen of [hospital, null]) {
    const look = of.map.lookAt(chosen, on, 12);
    if (!look.word) throw new Error("There is room for the word.");
    const word = moved(look.word, look.x, look.y);
    expect(touch(word, boxOf(hospital, look, on, of))).toBe(false);
  }
});

test.each([
  ["no pin", [], only([14.5596, 121.0796], [14.5596, 121.0806], [14.5588, 121.0802])],
  // There is a pin on every side. This one is neither chosen nor the ER.
  ["only the second", [2], only([14.56, 121.0792], [14.5602, 121.0808], [14.5594, 121.0806])],
])("with pins all around the person, the word covers %s", (_, covered, of) => {
  const on = measured(360, 480, { word: LONG_WORD, pins: sizesOf(of.pins) });
  const look = of.map.lookAt(of.pins[2] ?? null, on, 12);
  if (!look.word) throw new Error("There is room for the word.");
  const word = moved(look.word, look.x, look.y);
  const under = of.pins.filter((pin) => touch(word, boxOf(pin, look, on, of)));
  expect(under.map(({ number }) => number)).toEqual(covered);
});

test("the word goes where the map can be as close as without it", () => {
  const of = only([14.555, 121.07], [14.565, 121.05]);
  const on = measured(360, 480, { pins: sizesOf(of.pins) });
  const zoomWith = (word: Measured["word"]) =>
    of.map.lookAt(of.pins[1] ?? null, { ...on, word }, 12).zoom;
  expect(zoomWith(on.word)).toBe(zoomWith({ width: 0, height: 0 }));
});

test("on a map that the person moved, the word goes where the fewest pins are", () => {
  const covered = (of: { pins: Pin[]; map: typeof map }, zoom: number) => {
    const on = measured(360, 480, { pins: sizesOf(of.pins) });
    const word = of.map.wordAt(zoom, on);
    const stand = { around: you, zoom, x: 0, y: 0 };
    return of.pins.filter((pin) => touch(word, boxOf(pin, stand, on, of))).length;
  };
  // Far away, all pins are around the person. Closer by, there is a side without any.
  expect(covered({ pins, map }, 14)).toBe(0);
  // That pin is under the person on the right, where the word goes when it can.
  expect(covered(only([14.5599, 121.0801]), 12)).toBe(0);
});

test("a pin is clear when all of it is in view and no button is on it", () => {
  const on = measured(360, 480);
  const [first] = pins;
  if (!first) throw new Error("There is one.");
  // It stands to the left of its place and over it.
  expect(map.standOf(first).corner).toBe("bottom-right");
  expect(map.isClear(first, { x: 34, y: 34 }, on)).toBe(true);
  expect(map.isClear(first, { x: 33, y: 34 }, on)).toBe(false);
  expect(map.isClear(first, { x: 34, y: 33 }, on)).toBe(false);
  expect(map.isClear(first, { x: 360, y: 200 }, on)).toBe(true);
  expect(map.isClear(first, { x: 361, y: 200 }, on)).toBe(false);
  expect(map.isClear(first, { x: 320, y: 50 }, on)).toBe(false);
  expect(map.isClear(first, { x: 320, y: 481 }, on)).toBe(false);
});

test.each([
  ["under", 14.55],
  ["above", 14.57],
])("two pins at one position, %s the person, can both be read, one farther away", (_, lat) => {
  const of = only([lat, 121.09], [lat, 121.09]);
  const [first, second] = of.pins;
  if (!first || !second) throw new Error("Both are there.");
  const on = measured(360, 480, { pins: sizesOf(of.pins) });
  const stand = { around: first.place, zoom: 12, x: 0, y: 0 };
  const [near, far] = [boxOf(first, stand, on, of), boxOf(second, stand, on, of)];
  expect(touch(near, far)).toBe(false);
  expect(far.top > near.top).toBe(lat < you.lat);
});
