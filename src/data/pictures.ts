import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LayerSpecification } from "maplibre-gl";
import type { Hospital } from "../rules/hospital.ts";
import { mapLayers } from "../rules/map-layers.ts";
import { besideOf, CIRCLE, DRAWING, sceneOf, type Scene, type Spot } from "../rules/picture.ts";

const tokens = readFileSync("src/styles/tokens.css", "utf8");
function color(token: string): string {
  const [, value] = new RegExp(`--${token}: (#[0-9a-f]+);`).exec(tokens) ?? [];
  if (!value) throw new Error(`src/styles/tokens.css has no colour --${token}.`);
  return value;
}
const [plum, mint, red, white] = [color("plum"), color("mint"), color("red"), color("white")];

// Around the circle is a map as most people know one, in quiet greys and blues. Its colours are nowhere
// else on the site, so they are no tokens.
const AROUND: Record<string, object> = {
  land: { "background-color": "#f5f3f0" },
  green: { "fill-color": "#d3f8e2" },
  parks: { "fill-color": "#d3f8e2" },
  water: { "fill-color": "#90daee" },
  rivers: { "line-color": "#90daee" },
  small: { "line-color": "#dbe2ea" },
  "middle-edge": { "line-color": "#c3cfdc" },
  middle: { "line-color": "#c3cfdc" },
  "main-edge": { "line-color": "#7d9ab8" },
  main: { "line-color": "#94adc6" },
  areas: { "text-color": "#70757a", "text-halo-width": 1.2 },
  towns: { "text-color": "#3c4043", "text-halo-width": 1.2 },
};
const SIZES: Record<string, number> = { areas: 8.5, towns: 11 };
const FONT = "Arial";

const around = mapLayers(color, [FONT, FONT]).map((layer) => {
  const size = SIZES[layer.id];
  return {
    ...layer,
    paint: { ...layer.paint, ...AROUND[layer.id] },
    ...(size && { minzoom: 0, layout: { ...layer.layout, "text-size": size } }),
  } as LayerSpecification;
});
// Ours has no names, because the pins need the room.
const inside = mapLayers(color, [FONT, FONT]).filter(
  ({ id, type }) => type !== "symbol" && id !== "rivers",
);

const inner = (file: string) =>
  readFileSync(`src/components/${file}`, "utf8").replace(/^.*?<svg[^>]*>|<\/svg>\s*$/gs, "");
const tarsier = inner("tarsier.svg");
const icon = inner("icon.svg").replace(`fill="${mint}"`, `fill="${white}"`);

const PIN = 62;
// Of the path below. Its tip is at 50 and its red is 33 wide.
const pinAt = ({ x, y }: Spot) => {
  const size = PIN / 33;
  return `<g transform="translate(${x - 22 * size} ${y - 50 * size}) scale(${size})"><path d="M22 50C16.5 41 5.5 32.5 5.5 21a16.5 16.5 0 0 1 33 0C38.5 32.5 27.5 41 22 50Z" fill="${red}" stroke="${white}" stroke-width="4.5" paint-order="stroke" stroke-linejoin="round"/><path d="M22 13v16M14 21h16" stroke="${white}" stroke-width="5.2" stroke-linecap="round"/></g>`;
};

const RING = 10;
const EDGE = 9;
const HEAD = { width: 270, above: 112 };

// The tarsier behind the circle. Its body would show nowhere, and the ring covers where it is cut.
function peeking() {
  const size = HEAD.width / 182;
  const place = `translate(${CIRCLE.x - 195 * size} ${CIRCLE.y - CIRCLE.r - HEAD.above - 24 * size}) scale(${size})`;
  return `<style>.l{fill:none;stroke:${plum};stroke-width:4;stroke-linecap:round;stroke-linejoin:round}.a{fill:${mint}}.w{fill:${white}}.s{fill:${plum}}.edge *{fill:${white};stroke:${white};stroke-width:${4 + (2 * EDGE) / size}}</style>
<clipPath id="head"><rect x="${CIRCLE.x - 200}" width="400" height="${CIRCLE.y - CIRCLE.r + 24}"/></clipPath>
<g clip-path="url(#head)"><g class="edge" transform="${place}">${tarsier}</g><g transform="${place}">${tarsier}</g></g>`;
}

function lineTo(main: Spot, you: Spot) {
  const far = Math.hypot(main.x - you.x, main.y - you.y);
  const at = (part: number) =>
    `${you.x + (main.x - you.x) * part} ${you.y + (main.y - you.y) * part}`;
  return `<path d="M${at(52 / far)}L${at(1 - 14 / far)}" stroke="${plum}" stroke-width="10" stroke-dasharray=".1 19" stroke-linecap="round"/>`;
}

const disc = ({ x, y }: Spot, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

const drawing = (what: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${DRAWING.width}" height="${DRAWING.height}" viewBox="0 0 ${DRAWING.width} ${DRAWING.height}">${what}</svg>`;

// Under our map, and over the one around it.
const BEHIND = drawing(peeking() + disc(CIRCLE, CIRCLE.r + RING + EDGE - 1, white));

export const over = ({ main, other }: Pick<Scene, "main" | "other">, you: Spot) =>
  drawing(
    [
      `<circle cx="${CIRCLE.x}" cy="${CIRCLE.y}" r="${CIRCLE.r + RING / 2}" fill="none" stroke="${plum}" stroke-width="${RING}"/>`,
      lineTo(main, you),
      disc(you, 41, white),
      disc(you, 36, plum),
      disc(you, 30, white),
      disc(you, 17, plum),
      // The lower one stands in front.
      ...[main, ...(other ? [other] : [])].sort((a, b) => a.y - b.y).map(pinAt),
    ].join(""),
  );

const SHARED = { width: 1200, height: DRAWING.height };
const LEFT = (DRAWING.width - SHARED.width) / 2;
const RIGHT = LEFT + SHARED.width;
const MARK = { x: LEFT + 40, y: 486, size: 104 };
const CREDIT = { width: 280, height: 31 };

// A change of any of it, or of the position of a place or its neighbour, gives its picture another name,
// so an old one never shows. The fonts and draw.ts are not in it: see tools/pictures/README.md.
export const LOOK = {
  // On the page. Most phones have two or three dots for each pixel.
  width: 500,
  height: 150,
  scale: 2,
  mostBytes: 15_000,
  // For a search engine and a chat, cut from the middle.
  shared: { ...SHARED, left: LEFT, mostBytes: 100_000 },
  // Of the OpenStreetMap extract. draw.ts stops when its map is of another day.
  mapDay: "2026-12-23",
  font: FONT,
  around,
  inside,
  behind: BEHIND,
  over: over({ main: CIRCLE, other: CIRCLE }, { x: CIRCLE.x + 100, y: CIRCLE.y }),
  // The mark and the credit are only on the shared one, because the page has its own.
  mark: {
    ...MARK,
    draw: `<svg xmlns="http://www.w3.org/2000/svg" width="${MARK.size}" height="${MARK.size}" viewBox="0 0 32 32">${icon}</svg>`,
  },
  credit: { ...CREDIT, words: "© OpenStreetMap © OpenMapTiles" },
  // Left, top, width and height of where no name of a town goes, so that none is covered, or cut
  // by an edge of a file. A page cuts the sides elsewhere.
  taken: [
    [CIRCLE.x - 245, 30, 490, 600],
    [MARK.x, MARK.y, MARK.size, MARK.size],
    [RIGHT - CREDIT.width, DRAWING.height - CREDIT.height, CREDIT.width, CREDIT.height],
    ...[2, LEFT, RIGHT, DRAWING.width - 2].map((x) => [x - 2, 0, 4, DRAWING.height]),
    ...[2, DRAWING.height - 2].map((y) => [0, y - 2, DRAWING.width, 4]),
  ] as [number, number, number, number][],
};

type Pictured = Pick<Hospital, "id" | "at" | "isSure" | "kind">;

export function sceneFor({ id, at, isSure }: Pictured, every: Pictured[]): Scene | null {
  // A pin looks certain, so only a position that is right beyond doubt has a picture.
  return at && isSure ? sceneOf(at, besideOf({ id, at }, every)) : null;
}

// The file that a place should have for its page, or null when it gets none.
export function pictureFor(place: Pictured, every: Pictured[], look = LOOK): string | null {
  const scene = sceneFor(place, every);
  if (!scene) return null;
  const made = JSON.stringify([look, scene]);
  return `${place.id}-${createHash("sha256").update(made).digest("hex").slice(0, 12)}.webp`;
}

// The same picture, larger. Not every chat app takes the kind of file that the page has.
export const sharedOf = (file: string) => file.replace(/webp$/, "jpg");

export function pictureOf(place: Pictured, every: Pictured[], folder: string): string | null {
  const file = pictureFor(place, every);
  return file && [file, sharedOf(file)].every((one) => existsSync(join(folder, one))) ? file : null;
}

export const withoutPicture = <T extends Pictured>(hospitals: T[], folder: string): T[] =>
  hospitals.filter((hospital) => hospital.isSure && !pictureOf(hospital, hospitals, folder));
