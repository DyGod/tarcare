import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LayerSpecification, VariableAnchorOffsetCollectionSpecification } from "maplibre-gl";
import type { Hospital } from "../rules/hospital.ts";
import { mapLayers } from "../rules/map-layers.ts";

// Not in this repo, because they are many and tools/pictures/draw.ts makes them again. Without them,
// the pages show none.
export const PICTURES = process.env.PICTURES ?? "pictures";

// Ours, by names that the library reads the weight from.
export const FONTS: [string, string] = ["Hanken Grotesk Regular", "Hanken Grotesk Bold"];

const tokens = readFileSync("src/styles/tokens.css", "utf8");
function color(token: string): string {
  const [, value] = new RegExp(`--${token}: (#[0-9a-f]+);`).exec(tokens) ?? [];
  if (!value) throw new Error(`src/styles/tokens.css has no colour --${token}.`);
  return value;
}

const SIZE = { width: 336, height: 192 };
const PIN = { width: 44, height: 56 };
// How far the tip is under the top of the pin, without its white edge, and so under its middle.
const TIP = 50;
const DOWN = TIP - PIN.height / 2;

// They all stand at the place itself, in a source of that one point.
const mark = (id: string, layout: object): LayerSpecification => ({
  id,
  type: "symbol",
  source: "pin",
  layout: { "icon-image": id, "icon-allow-overlap": true, ...layout },
});

// The name of the town is often where the pin is. Here it may stand a little to one side.
const SIDES: VariableAnchorOffsetCollectionSpecification = [
  "center",
  [0, 0],
  "top",
  [0, 0.8],
  "bottom",
  [0, -0.8],
  "left",
  [1.8, 0],
  "right",
  [-1.8, 0],
];
const besidePin = (layer: LayerSpecification): LayerSpecification =>
  layer.type === "symbol"
    ? {
        ...layer,
        layout: { ...layer.layout, "text-variable-anchor-offset": SIDES },
      }
    : layer;

// A change of any of it, or of the position of a place, gives its picture another name, so an old one
// never shows. The font and draw.ts are not in it: see tools/pictures/README.md.
export const LOOK = {
  ...SIZE,
  // Of the OpenStreetMap extract. draw.ts stops when its map is of another day.
  mapDay: "2026-12-23",
  // The first one that has the name of a town or a part of it, or else the first.
  zooms: [13.5, 13, 12.5, 12],
  // Most phones have two or three dots for each pixel.
  scale: 2,
  mostBytes: 15_000,
  images: {
    // As the pins on the map. The white edge is behind it, so that the tip ends where the path does.
    pin: {
      ...PIN,
      draw: `<path d="M22 ${TIP}C16.5 41 5.5 32.5 5.5 21a16.5 16.5 0 0 1 33 0C38.5 32.5 27.5 41 22 ${TIP}Z" fill="${color("plum")}" stroke="${color("white")}" stroke-width="6" stroke-linejoin="round" paint-order="stroke"/><path d="M22 12.5v17M13.5 21h17" stroke="${color("white")}" stroke-width="5" stroke-linecap="round"/>`,
    },
    // Unseen, along each edge, because a name gives way to them and is then never cut in half.
    beside: { width: 2, height: SIZE.height, draw: "" },
    across: { width: SIZE.width, height: 2, draw: "" },
  },
  // How far the place is under the middle, so that the pin is in the middle.
  down: DOWN,
  layers: [
    ...mapLayers(color, FONTS).map(besidePin),
    ...[-1, 1].flatMap((side) => [
      mark(`beside${side}`, {
        "icon-image": "beside",
        "icon-offset": [(side * SIZE.width) / 2, -DOWN],
      }),
      mark(`across${side}`, {
        "icon-image": "across",
        "icon-offset": [0, (side * SIZE.height) / 2 - DOWN],
      }),
    ]),
    mark("pin", { "icon-offset": [0, -DOWN] }),
    // Their own type is too deep for TypeScript to follow into the browser of draw.ts.
  ] as object[],
};

type Pictured = Pick<Hospital, "id" | "at" | "isSure">;

// The file that a place should have, or null when it gets none: a pin looks certain, so only a position
// that is right beyond doubt has one.
export function pictureFor({ id, at, isSure }: Pictured, look = LOOK): string | null {
  if (!at || !isSure) return null;
  const made = JSON.stringify([look, at.lat, at.lon]);
  return `${id}-${createHash("sha256").update(made).digest("hex").slice(0, 12)}.webp`;
}

export function pictureOf(hospital: Pictured, folder = PICTURES): string | null {
  const file = pictureFor(hospital);
  return file && existsSync(join(folder, file)) ? file : null;
}

export const withoutPicture = <T extends Pictured>(hospitals: T[], folder = PICTURES): T[] =>
  hospitals.filter((hospital) => hospital.isSure && !pictureOf(hospital, folder));
