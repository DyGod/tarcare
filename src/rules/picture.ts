import { distanceKm, type Point } from "./distance.ts";
import type { Hospital } from "./hospital.ts";

// The drawing that every picture of a hospital is cut from, in its own dots. A circle in the middle has
// our map. The sides are so wide that a page can cut them off and still show the whole circle.
export const DRAWING = { width: 2100, height: 630 };
export const CIRCLE = { x: DRAWING.width / 2, y: 384, r: 216 };

export interface Spot {
  x: number;
  y: number;
}

export interface Scene {
  // What is in the middle of the drawing.
  center: Point;
  zoom: number;
  // How many dots of the drawing one of the map takes.
  scale: number;
  main: Spot;
  other: Spot | null;
  // Where the dot for a visitor may stand, best first. It is only an example of where someone could be.
  you: [Spot, ...Spot[]];
}

// Further apart than this, two places need a map from further out than we have.
export const MOST_KM = 4;
// Closer than this, their streets would be too large to know the area.
const LEAST_KM = 0.35;

// Between the tips of the two pins, and from the middle between them to the visitor.
const APART = 225;
const ASIDE = 122;
const MIDDLE = { x: CIRCLE.x, y: CIRCLE.y + 4 };

// The map has nothing for less than this.
const LEAST_ZOOM = 12;
export const SCALES = [2.5, 1.6, 1] as const;
const TILE = 512;

type Placed = Pick<Hospital, "id" | "at" | "isSure" | "kind">;

// The other hospital on the picture. A pin looks certain, so its position must be too.
export function besideOf({ id, at }: Pick<Placed, "id" | "at">, every: Placed[]): Point | null {
  if (!at) return null;
  const [nearest] = every
    .flatMap((other) =>
      other.kind === "hospital" && other.isSure && other.at && other.id !== id
        ? [{ id: other.id, at: other.at, km: distanceKm(at, other.at) }]
        : [],
    )
    .filter(({ km }) => km >= LEAST_KM && km <= MOST_KM)
    .sort((a, b) => a.km - b.km || a.id - b.id);
  return nearest?.at ?? null;
}

// On the square map of the whole world, from 0 to 1.
function onWorld({ lat, lon }: Point): Spot {
  const sine = Math.sin((lat * Math.PI) / 180);
  return {
    x: (lon + 180) / 360,
    y: 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI),
  };
}
const fromWorld = ({ x, y }: Spot): Point => ({
  lat: (360 / Math.PI) * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - 90,
  lon: x * 360 - 180,
});

// `size` is that of the whole world, in dots of the drawing.
const centerFor = (place: Spot, shown: Spot, size: number) =>
  fromWorld({
    x: place.x + (DRAWING.width / 2 - shown.x) / size,
    y: place.y + (DRAWING.height / 2 - shown.y) / size,
  });

function sceneAlone(at: Point): Scene {
  const [scale] = SCALES;
  const zoom = 13.5;
  const main = { x: CIRCLE.x + 60, y: CIRCLE.y - 10 };
  return {
    center: centerFor(onWorld(at), main, TILE * 2 ** zoom * scale),
    zoom,
    scale,
    main,
    other: null,
    you: [
      { x: CIRCLE.x - 80, y: CIRCLE.y + 80 },
      { x: CIRCLE.x - 100, y: CIRCLE.y - 60 },
      { x: CIRCLE.x + 60, y: CIRCLE.y + 135 },
      { x: CIRCLE.x + 130, y: CIRCLE.y + 95 },
      { x: CIRCLE.x + 140, y: CIRCLE.y - 90 },
    ],
  };
}

export function sceneOf(at: Point, beside: Point | null): Scene {
  if (!beside) return sceneAlone(at);
  const [a, b] = [onWorld(at), onWorld(beside)];
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const far = Math.hypot(b.x - a.x, b.y - a.y);
  const size = APART / far;
  const zoomAt = (scale: number) => Math.log2(size / scale / TILE);
  const scale = SCALES.find((one) => zoomAt(one) >= LEAST_ZOOM) ?? SCALES[2];
  const shown = ({ x, y }: Spot) => ({
    x: MIDDLE.x + (x - middle.x) * size,
    y: MIDDLE.y + (y - middle.y) * size,
  });
  // Straight to the side of the line between the two. Below it first, because the pins stand up.
  const side = b.x < a.x ? -1 : 1;
  const across = { x: (-side * (b.y - a.y)) / far, y: (side * (b.x - a.x)) / far };
  const aside = (by: number) => ({ x: MIDDLE.x + across.x * by, y: MIDDLE.y + across.y * by });
  return {
    center: centerFor(middle, MIDDLE, size),
    zoom: zoomAt(scale),
    scale,
    main: shown(a),
    other: shown(b),
    you: [aside(ASIDE), aside(-ASIDE)],
  };
}
