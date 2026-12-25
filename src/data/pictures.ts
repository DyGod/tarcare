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
        layout: {
          ...layer.layout,
          "text-variable-anchor-offset": SIDES,
        },
      }
    : layer;

// All that decides how a picture looks. A change of any of it, or of the position of a place, gives its
// picture another name, so an old one never shows.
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
    // As the pins on the map, with a tip that points straight at the place.
    pin: {
      ...PIN,
      draw: `<path d="M22 53C16 43 4 34 4 21a18 18 0 0 1 36 0c0 13-12 22-18 32Z" fill="${color("plum")}" stroke="${color("white")}" stroke-width="3" stroke-linejoin="round"/><path d="M22 12.5v17M13.5 21h17" stroke="${color("white")}" stroke-width="5" stroke-linecap="round"/>`,
    },
    // Unseen, along each edge, because a name gives way to them and is then never cut in half.
    beside: { width: 2, height: SIZE.height, draw: "" },
    across: { width: SIZE.width, height: 2, draw: "" },
  },
  // How far the place is under the middle, so that the pin is in the middle.
  down: PIN.height / 2,
  layers: [
    ...mapLayers(color, FONTS).map(besidePin),
    ...[-1, 1].flatMap((side) => [
      mark(`beside${side}`, {
        "icon-image": "beside",
        "icon-offset": [(side * SIZE.width) / 2, -PIN.height / 2],
      }),
      mark(`across${side}`, {
        "icon-image": "across",
        "icon-offset": [0, (side * SIZE.height) / 2 - PIN.height / 2],
      }),
    ]),
    mark("pin", { "icon-anchor": "bottom" }),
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

export const withoutPicture = (hospitals: Pictured[], folder = PICTURES): number[] =>
  hospitals
    .filter((hospital) => hospital.isSure && !pictureOf(hospital, folder))
    .map(({ id }) => id);
