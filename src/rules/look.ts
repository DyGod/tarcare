import type { Point } from "./distance.ts";
import { moved, pixelsFrom, touch, viewOf, type Box, type Mark, type View } from "./frame.ts";
import { firstPins, withEr, type Pin } from "./pins.ts";

interface Size {
  width: number;
  height: number;
}
// All in pixels. The boxes are on the map, from its left top corner.
export interface Measured {
  // The part of the map that nothing covers but its own buttons, which are in it.
  room: Box;
  taken: Box[];
  // The size of the text, which everything on the map follows.
  rem: number;
  word: Size;
  // Of each pin, in their order.
  pins: Size[];
}
export interface Look extends Pick<View, "zoom" | "x" | "y"> {
  // This place is then at x and y.
  around: Point;
  // Where the word at the person goes, around the place of the person. Null when the person is not in
  // view, and it can go anywhere.
  word: Box | null;
}

// From one pin to the next one above it at the same position, so that both can be read.
const FLOOR_REM = 2.375;
// Half of the dot at the person, which map.css draws.
const DOT_REM = 0.75;

// Where the map of these pins looks, around the person at `at`, and how all of it stands there.
export function looksAt(at: Point, pins: Pin[]) {
  // A pin points at its place with one corner and leans away from the person, so that it never stands
  // on them, however far away the map is.
  const leans = ({ place }: Pin) => ({ left: place.lon < at.lon, down: place.lat < at.lat });
  const rise = (pin: Pin) => FLOOR_REM * pin.floor * (leans(pin).down ? 1 : -1);
  const markOf = (pin: Pin, { rem, pins: sizes }: Measured): Mark => {
    const { width = 0, height = 0 } = sizes[pins.indexOf(pin)] ?? {};
    const { left, down } = leans(pin);
    const covers = { left: 0, top: 0, right: width, bottom: height };
    const y = rem * rise(pin) - (down ? 0 : height);
    return { place: pin.place, covers: moved(covers, left ? -width : 0, y) };
  };
  // Where the word can go: under the dot, beside it or over it.
  const sides = ({ rem, word: { width, height } }: Measured): Box[] => {
    const near = DOT_REM * rem;
    return [
      [-near, near],
      [-near - width, -height / 2],
      [near - width, -near - height],
      [near, -height / 2],
      [-near, 1.5 * rem],
    ].map(([left = 0, top = 0]) => ({ left, top, right: left + width, bottom: top + height }));
  };
  const pinsOn = (side: Box, zoom: number, measured: Measured, among = pins) =>
    among.filter((pin) => {
      const { place, covers } = markOf(pin, measured);
      const { x, y } = pixelsFrom(at, place, zoom);
      return touch(side, moved(covers, x, y));
    }).length;

  return {
    // The corner that a pin points with, and how many rem it goes down for its floor.
    standOf: (pin: Pin) => {
      const { left, down } = leans(pin);
      const corner = `${down ? "top" : "bottom"}-${left ? "right" : "left"}` as const;
      return { corner, rise: rise(pin) };
    },

    // The person with the chosen hospital, or with the first few when none is. `zoom` is that of now.
    lookAt: (chosen: Pin | null, measured: Measured, zoom: number): Look => {
      const { room, taken, rem } = measured;
      const mark = (pin: Pin) => markOf(pin, measured);
      const others = chosen ? [] : pins.map(mark);
      const near = DOT_REM * rem;
      const person = { place: at, covers: { left: -near, top: -near, right: near, bottom: near } };
      let found: { view: View; word: Box } | null = null;
      for (const shown of chosen ? withEr(chosen, pins) : firstPins(pins)) {
        // The word goes where it covers the fewest pins, first of all these, and then where the map can
        // be the closest.
        const [best] = sides(measured)
          .flatMap((word) => {
            const marks = [person, { place: at, covers: word }, ...shown.map(mark)];
            const view = viewOf(at, marks, others, room, taken);
            if (!view) return [];
            const these = pinsOn(word, view.zoom, measured, shown);
            return { view, word, these, all: pinsOn(word, view.zoom, measured) };
          })
          .sort((a, b) => a.these - b.these || a.all - b.all || b.view.zoom - a.view.zoom);
        if (best && (!found || best.view.blocked < found.view.blocked)) found = best;
        if (found?.view.blocked === 0) break;
      }
      if (found) {
        const { view, word } = found;
        return { around: at, zoom: view.zoom, x: view.x, y: view.y, word };
      }
      // Without room for the person too, the hospital matters most.
      const most = chosen ?? pins.find(({ isEr }) => isEr);
      const only = most ? mark(most) : person;
      const { left, right, top, bottom } = only.covers;
      const alone = viewOf(only.place, [only], others, room, taken) ?? {
        // It does not fit either, so its middle goes in the middle of what is free beside the buttons.
        zoom,
        x: (room.left + Math.min(room.right, ...taken.map((one) => one.left)) - left - right) / 2,
        y: (room.top + room.bottom - top - bottom) / 2,
      };
      return { around: only.place, zoom: alone.zoom, x: alone.x, y: alone.y, word: null };
    },

    wordAt: (zoom: number, measured: Measured): Box =>
      sides(measured).reduce((best, side) =>
        pinsOn(side, zoom, measured) < pinsOn(best, zoom, measured) ? side : best,
      ),

    // Whether all of a pin can be seen and tapped, with its place at this point.
    isClear: (pin: Pin, { x, y }: { x: number; y: number }, measured: Measured): boolean => {
      const { room, taken } = measured;
      const box = moved(markOf(pin, measured).covers, x, y);
      return (
        box.left >= room.left &&
        box.top >= room.top &&
        box.right <= room.right &&
        box.bottom <= room.bottom &&
        !taken.some((one) => touch(one, box))
      );
    },
  };
}
