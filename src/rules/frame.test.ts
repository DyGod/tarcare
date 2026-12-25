import { expect, test } from "vitest";
import { FARTHEST, moved, pixelsFrom, touch, viewOf, type Box, type Mark } from "./frame.ts";

const you = { lat: 14.56, lon: 121.08 };
const pin: Box = { left: 0, top: -34, right: 34, bottom: 0 };
const room: Box = { left: 0, top: 0, right: 360, bottom: 300 };
const buttons: Box[] = [{ left: 256, top: 8, right: 352, bottom: 104 }];
const at = (lat: number, lon: number): Mark => ({ place: { lat, lon }, covers: pin });
const mine: Mark = { place: you, covers: { left: -12, top: -12, right: 40, bottom: 28 } };
const placed = (mark: Mark, view: NonNullable<ReturnType<typeof viewOf>>) => {
  const { x, y } = pixelsFrom(you, mark.place, view.zoom);
  return moved(mark.covers, x + view.x, y + view.y);
};
const isInside = (box: Box) =>
  box.left >= room.left &&
  box.top >= room.top &&
  box.right <= room.right &&
  box.bottom <= room.bottom;

test("a place is as far on the map as the library draws it", () => {
  // At zoom 0 the whole world is one tile of 512 pixels.
  expect(pixelsFrom({ lat: 0, lon: -180 }, { lat: 0, lon: 180 }, 0)).toEqual({ x: 512, y: 0 });
  expect(pixelsFrom({ lat: 0, lon: 0 }, { lat: 85.0511, lon: 0 }, 0).y).toBeCloseTo(-256, 2);
  expect(pixelsFrom({ lat: 0, lon: 0 }, { lat: 0, lon: 90 }, 1).x).toBe(256);
});

test.each([
  ["to the right and up, where the buttons are", 14.6, 121.13],
  ["far south", 13.9, 121.08],
  ["next to the person", 14.5601, 121.0801],
])("a hospital %s is in view with the person, clear of the buttons", (_, lat, lon) => {
  const hospital = at(lat, lon);
  const view = viewOf(you, () => [mine, hospital], [], room, buttons);
  if (!view) throw new Error("They fit");
  for (const box of [placed(mine, view), placed(hospital, view)]) {
    expect(isInside(box)).toBe(true);
    expect(buttons.some((button) => touch(box, button))).toBe(false);
  }
});

test("other pins do not end up under a button when there is a way around it", () => {
  const near = at(14.565, 121.07);
  const others = [at(14.6, 121.1), at(14.605, 121.11), at(14.59, 121.105)];
  const view = viewOf(you, () => [mine, near], others, room, buttons);
  if (!view) throw new Error("They fit");
  expect(others.filter((one) => touch(placed(one, view), buttons[0] ?? pin))).toEqual([]);
});

test("says so when there is no room, even from the farthest", () => {
  expect(viewOf(you, () => [mine, at(-60, 121)], [], room, buttons)).toBeNull();
  expect(viewOf(you, () => [mine], [], { ...room, bottom: 30 }, buttons)).toBeNull();
  expect(FARTHEST).toBeGreaterThan(3);
});
