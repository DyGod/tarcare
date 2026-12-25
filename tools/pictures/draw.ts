// Draws the picture of the map for each checked place that has none as it should look now. README.md
// beside this file says how to make the map that it reads.
// Usage: node tools/pictures/draw.ts [--map <file.mbtiles>] [numbers of places]
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import type * as Library from "maplibre-gl";
import { hospitals } from "../../src/data/hospitals.ts";
import { FONTS, LOOK, pictureFor, PICTURES, withoutPicture } from "../../src/data/pictures.ts";
import type { Point } from "../../src/rules/distance.ts";

const { values, positionals } = parseArgs({
  options: { map: { type: "string", default: ".cache/philippines.mbtiles" } },
  allowPositionals: true,
});
const only = new Set(positionals.map(Number));
const missing = new Set(withoutPicture(hospitals));
const wanted = hospitals.filter(({ id }) => missing.has(id) && (!only.size || only.has(id)));

function openMap(file: string) {
  if (!existsSync(file))
    throw new Error(
      `${wanted.length} pictures are missing, and there is no map at ${file} to draw them from. See tools/pictures/README.md.`,
    );
  const map = new DatabaseSync(file, { readOnly: true });
  const metadata = map.prepare("SELECT value FROM metadata WHERE name = ?");
  const told = (name: string) => String(metadata.get(name)?.value);
  const day = told("planetiler:osm:osmosisreplicationtime").slice(0, 10);
  if (day !== LOOK.mapDay)
    throw new Error(
      `The map is of ${day}. Set mapDay in src/data/pictures.ts to that day, and all pictures are drawn again.`,
    );
  const one = map.prepare(
    "SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?",
  );
  return {
    zooms: { minzoom: Number(told("minzoom")), maxzoom: Number(told("maxzoom")) },
    // These files count the rows from the south.
    tile: (z: number, x: number, y: number) => one.get(z, x, 2 ** z - 1 - y)?.tile_data,
  };
}

// The browser asks this computer for everything, and no other server.
async function serve(tile: ReturnType<typeof openMap>["tile"]) {
  const server = createServer(({ url = "/" }, response) => {
    const [, kind, ...rest] = url.split("/");
    const send = (type: string, body: unknown, headers = {}) => {
      response.writeHead(200, { "Content-Type": type, ...headers }).end(body);
    };
    if (kind === "tile") {
      const [z = 0, x = 0, y = 0] = rest.map(Number);
      const body = tile(z, x, y);
      if (body) send("application/x-protobuf", body, { "Content-Encoding": "gzip" });
      else response.writeHead(204).end();
    } else if (kind === "library")
      send("text/javascript", readFileSync(join("node_modules/maplibre-gl/dist", rest.join("/"))));
    else if (kind === "font") send("font/woff2", readFileSync("src/styles/hanken-grotesk.woff2"));
    else send("text/html", "<!doctype html><title>Pictures</title>");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("The server has no port.");
  return { server, url: `http://127.0.0.1:${address.port}` };
}

async function drawAll() {
  const { tile, zooms } = openMap(values.map);
  const { server, url } = await serve(tile);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(url);
    const map = await page.evaluateHandle(
      async ({ url, look, fonts, zooms }) => {
        const { Map: LibraryMap, setWorkerUrl } = (await import(
          `${url}/library/maplibre-gl.mjs`
        )) as typeof Library;
        setWorkerUrl(`${url}/library/maplibre-gl-worker.mjs`);
        // Without an address for letters, the library draws them with the fonts of the page.
        for (const name of fonts)
          document.fonts.add(
            await new FontFace(name, `url(${url}/font)`, { weight: "500 800" }).load(),
          );
        const box = document.createElement("div");
        box.style.cssText = `width: ${look.width}px; height: ${look.height}px`;
        document.body.append(box);
        const map = new LibraryMap({
          container: box,
          style: {
            version: 8,
            sources: {
              osm: { type: "vector", tiles: [`${url}/tile/{z}/{x}/{y}`], ...zooms },
              pin: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
            },
            layers: look.layers as Library.StyleSpecification["layers"],
          },
          pixelRatio: look.scale,
          fadeDuration: 0,
          interactive: false,
          attributionControl: false,
          canvasContextAttributes: { preserveDrawingBuffer: true },
        });
        for (const [name, { width, height, draw }] of Object.entries(look.images)) {
          const image = new Image(width * look.scale, height * look.scale);
          image.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${image.width}" height="${image.height}" viewBox="0 0 ${width} ${height}">${draw}</svg>`)}`;
          await image.decode();
          map.addImage(name, image, { pixelRatio: look.scale });
        }
        await map.once("load");
        return map;
      },
      { url, look: LOOK, fonts: FONTS, zooms },
    );
    const drawAt = (at: Point) =>
      map.evaluate(
        async (map, { at, down, mostBytes, zooms }) => {
          const faults: string[] = [];
          const listening = map.on("error", ({ error }) => faults.push(error.message));
          const pin = map.getSource<Library.GeoJSONSource>("pin");
          await pin?.setData({ type: "Point", coordinates: [at.lon, at.lat] });
          const show = async (zoom: number) => {
            map.jumpTo({ center: at, zoom, padding: { top: 2 * down } });
            map.triggerRepaint();
            await map.once("idle");
            return map.queryRenderedFeatures().filter(({ source }) => source === "osm");
          };
          let zoom = 0;
          let isNamed = false;
          for (const next of zooms) {
            const seen = await show((zoom = next));
            // Nearly every town has a part with that name, so it does not say which town this is.
            isNamed = seen.some(
              ({ sourceLayer, properties }) =>
                sourceLayer === "place" && properties.name !== "Poblacion",
            );
            if (isNamed) break;
          }
          if (!isNamed) await show((zoom = zooms[0] ?? 0));
          if (!map.queryRenderedFeatures().some(({ source }) => source === "osm"))
            throw new Error("The map has nothing there.");
          listening.unsubscribe();
          if (faults.length) throw new Error(faults.join(", "));
          // The best that is light enough.
          for (let quality = 80; quality > 0; quality -= 5) {
            const [, data = ""] = map
              .getCanvas()
              .toDataURL("image/webp", quality / 100)
              .split(",");
            if (atob(data).length <= mostBytes) return { data, quality, zoom };
          }
          throw new Error("No picture of it is light enough.");
        },
        { at, ...LOOK },
      );
    mkdirSync(PICTURES, { recursive: true });
    for (const hospital of wanted) {
      const { id, name, at } = hospital;
      const file = pictureFor(hospital);
      if (!at || !file) continue;
      const { data, quality, zoom } = await drawAt(at).catch((cause: unknown) => {
        throw new Error(`There is no picture of ${id}, ${name}.`, { cause });
      });
      for (const old of globSync(`${id}-*.webp`, { cwd: PICTURES })) rmSync(join(PICTURES, old));
      const bytes = Buffer.from(data, "base64");
      writeFileSync(join(PICTURES, file), bytes);
      console.log(
        `${file}: ${name}, ${(bytes.length / 1000).toFixed(1)} KB, zoom ${zoom}, quality ${quality}`,
      );
    }
  } finally {
    await browser.close();
    server.close();
  }
}

const started = performance.now();
if (wanted.length) await drawAll();
const seconds = (performance.now() - started) / 1000;
const left = withoutPicture(hospitals).length;
console.log(
  `Drew ${wanted.length} pictures in ${seconds.toFixed(0)} seconds. ${left} checked places have none.`,
);
