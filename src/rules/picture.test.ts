import { expect, test } from "vitest";
import type { Point } from "./distance.ts";
import { besideOf, CIRCLE, DRAWING, MOST_KM, sceneOf, SCALES, type Spot } from "./picture.ts";

const at = { lat: 14.5605, lon: 121.0765 };
const KM = 1 / 111.2;
const north = (km: number) => ({ lat: at.lat + km * KM, lon: at.lon });
const place = (id: number, km: number, more = {}) => ({
  id,
  at: north(km),
  isSure: true,
  kind: "hospital" as const,
  ...more,
});
const here = place(1, 0);

test("the other pin is the nearest hospital that is sure, not too close and not too far", () => {
  expect(besideOf(here, [here, place(2, 2), place(3, 1)])).toEqual(north(1));
  expect(besideOf(here, [place(2, 0.1), place(3, 1)])).toEqual(north(1));
  expect(besideOf(here, [place(2, 1, { isSure: false }), place(3, 2)])).toEqual(north(2));
  expect(besideOf(here, [place(2, 1, { kind: "infirmary" }), place(3, 2)])).toEqual(north(2));
  expect(besideOf(here, [here, place(2, MOST_KM + 0.1)])).toBeNull();
  expect(besideOf({ ...here, at: null }, [place(2, 1)])).toBeNull();
});

// Where the map itself puts a point, worked out in another way than the code does: from the size of a
// dot at that height, which is close enough over a few kilometres.
function onMap(point: Point, { center, zoom, scale }: ReturnType<typeof sceneOf>): Spot {
  const dots = ((512 * 2 ** zoom) / 360) * scale;
  return {
    x: DRAWING.width / 2 + (point.lon - center.lon) * dots,
    y: DRAWING.height / 2 - ((point.lat - center.lat) * dots) / Math.cos((at.lat * Math.PI) / 180),
  };
}
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

const others = [0.4, 1.2, 2.4, MOST_KM].flatMap((km) =>
  [0, 45, 90, 135, 180, 270].map((turn) => {
    const angle = (turn * Math.PI) / 180;
    return {
      lat: at.lat + km * KM * Math.cos(angle),
      lon: at.lon + (km * KM * Math.sin(angle)) / Math.cos((at.lat * Math.PI) / 180),
    };
  }),
);

test("each pin stands on its place, inside the circle, with the visitor beside them", () => {
  for (const other of [null, ...others]) {
    const scene = sceneOf(at, other);
    expect(apart(scene.main, onMap(at, scene))).toBeLessThan(1);
    if (other && scene.other) expect(apart(scene.other, onMap(other, scene))).toBeLessThan(1);
    expect(scene.other === null).toBe(other === null);
    const pins = [scene.main, ...(scene.other ? [scene.other] : [])];
    for (const spot of [...pins, ...scene.you])
      expect(apart(spot, CIRCLE)).toBeLessThan(CIRCLE.r - 45);
    for (const you of scene.you)
      for (const pin of pins) expect(apart(you, pin)).toBeGreaterThan(100);
  }
});

test("the map is never asked for more than it has", () => {
  for (const other of others) expect(sceneOf(at, other).zoom).toBeGreaterThanOrEqual(12);
  const scales = new Set(others.map((other) => sceneOf(at, other).scale));
  expect([...scales].sort()).toEqual([...SCALES].sort());
});

test("the visitor stands under the line between the pins first", () => {
  for (const other of others) {
    const { you } = sceneOf(at, other);
    expect(you[0].y).toBeGreaterThanOrEqual((you[1]?.y ?? 0) - 1);
  }
});
