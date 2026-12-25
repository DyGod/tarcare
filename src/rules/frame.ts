import type { Point } from "./distance.ts";

/** In pixels, down and to the right. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Something on the map, and what it covers around the place where it stands. */
export interface Mark {
  place: Point;
  covers: Box;
}

/** How to look at the map: how close, and where on the screen one place then is. */
export interface View {
  zoom: number;
  x: number;
  y: number;
  /** How many of the other pins are under a button. */
  blocked: number;
}

/** The whole country then still fills the map, and the pins are not all one dot. */
export const FARTHEST = 5;
const CLOSEST = 15;
const ZOOM_STEP = 0.25;
/** How much closer the map would be if it did not have to keep the other pins free. */
const GIVE_WAY = 0.5;
const STEP = 6;
/** Between two things that must not touch. */
const GAP = 6;

export const touch = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

export const moved = ({ left, top, right, bottom }: Box, x: number, y: number): Box => ({
  left: left + x,
  top: top + y,
  right: right + x,
  bottom: bottom + y,
});

const mercator = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI);

/** How far a place is from another one on the map. */
export function pixelsFrom(from: Point, to: Point, zoom: number) {
  const world = 512 * 2 ** zoom;
  return {
    x: ((to.lon - from.lon) / 360) * world,
    y: (mercator(from.lat) - mercator(to.lat)) * world,
  };
}

/**
 * The closest look at the map with all of `marks` inside `room` and clear of what is `taken`, as by
 * a button. As few of the `others` as possible end up under one, where nobody could tap them. Null
 * when the marks do not fit at all. The answer says where `around` is.
 */
export function viewOf(
  around: Point,
  marks: (zoom: number) => Mark[],
  others: Mark[],
  room: Box,
  taken: Box[],
): View | null {
  let best: (View & { off: number }) | null = null;
  let first = CLOSEST;
  const middle = { x: (room.left + room.right) / 2, y: (room.top + room.bottom) / 2 };
  const kept = taken.map(({ left, top, right, bottom }) => ({
    left: left - GAP,
    top: top - GAP,
    right: right + GAP,
    bottom: bottom + GAP,
  }));
  for (let zoom = CLOSEST; zoom >= FARTHEST; zoom -= ZOOM_STEP) {
    if (best && zoom < first - GIVE_WAY) break;
    const at = ({ place, covers }: Mark) => {
      const { x, y } = pixelsFrom(around, place, zoom);
      return moved(covers, x, y);
    };
    const framed = marks(zoom).map(at);
    const rest = others.map(at);
    const all = {
      left: Math.min(...framed.map(({ left }) => left)),
      top: Math.min(...framed.map(({ top }) => top)),
      right: Math.max(...framed.map(({ right }) => right)),
      bottom: Math.max(...framed.map(({ bottom }) => bottom)),
    };
    for (let y = room.top + GAP - all.top; y <= room.bottom - GAP - all.bottom; y += STEP)
      for (let x = room.left + GAP - all.left; x <= room.right - GAP - all.right; x += STEP) {
        const isUnder = (box: Box) => kept.some((one) => touch(moved(box, x, y), one));
        if (framed.some(isUnder)) continue;
        const blocked = rest.filter(isUnder).length;
        const off = Math.hypot(
          x + (all.left + all.right) / 2 - middle.x,
          y + (all.top + all.bottom) / 2 - middle.y,
        );
        if (!best) first = zoom;
        if (
          !best ||
          blocked < best.blocked ||
          (blocked === best.blocked && zoom === best.zoom && off < best.off)
        )
          best = { zoom, x, y, blocked, off };
      }
  }
  return best;
}
