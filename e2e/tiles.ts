import type { BrowserContext } from "@playwright/test";

export const TILES = "https://tiles.openfreemap.org";

// The few parts of a protocol buffer that a vector tile is made of.
const number = (value: number): number[] =>
  value > 127 ? [(value & 127) | 128, ...number(value >>> 7)] : [value];
const field = (id: number, value: number | number[] | string): number[] => {
  if (typeof value === "number") return [id << 3, ...number(value)];
  const bytes = [...Buffer.from(value)];
  return [(id << 3) | 2, ...number(bytes.length), ...bytes];
};
// One layer with one thing in it: a point (1), lines (2) or an area (3).
const layer = (name: string, type: number, shape: number[], tags: Record<string, string> = {}) =>
  field(3, [
    ...field(15, 2),
    ...field(1, name),
    ...field(2, [
      ...field(
        2,
        Object.keys(tags).flatMap((_, i) => [i, i]),
      ),
      ...field(3, type),
      ...field(4, shape.flatMap(number)),
    ]),
    ...Object.keys(tags).flatMap((key) => field(3, key)),
    ...Object.values(tags).flatMap((value) => field(4, field(1, value))),
    ...field(5, 4096),
  ]);
// A tile that is all water, with a town and four roads over it. Moves count double in a tile.
const TILE = Buffer.from([
  ...layer("water", 3, [9, 0, 0, 26, 8192, 0, 0, 8192, 8191, 0, 15]),
  ...layer(
    "transportation",
    2,
    [9, 0, 1024, 10, 8192, 0, ...[1, 2, 3].flatMap(() => [9, 8191, 2048, 10, 8192, 0])],
    { class: "primary" },
  ),
  ...layer("place", 1, [9, 4096, 4096], { class: "town", name: "Bayan" }),
]);
// Answers for the tile server, so that no test depends on it. A test cannot answer what a worker asks
// for in WebKit, so there the tile is in the address, and the worker comes without our own rules, which
// block such an address. The page keeps them.
export async function answerTiles(context: BrowserContext) {
  const isWebKit = context.browser()?.browserType().name() === "webkit";
  const tiles = [
    isWebKit
      ? `data:application/x-protobuf;base64,${TILE.toString("base64")}`
      : `${TILES}/planet/{z}/{x}/{y}.pbf`,
  ];
  if (isWebKit)
    // From the disk, because asking the server a second time now and then got no answer.
    await context.route("**/_astro/maplibre-gl-worker*", (route) =>
      route.fulfill({
        path: `dist${new URL(route.request().url()).pathname}`,
        contentType: "text/javascript",
      }),
    );
  await context.route(`${TILES}/**`, (route) => {
    const headers = { "Access-Control-Allow-Origin": "*" };
    const url = route.request().url();
    if (url.startsWith(`${TILES}/fonts/`)) return route.fulfill({ headers, body: "" });
    if (url !== `${TILES}/planet`) return route.fulfill({ headers, body: TILE });
    return route.fulfill({ headers, json: { tilejson: "3.0.0", tiles, minzoom: 0, maxzoom: 14 } });
  });
}
