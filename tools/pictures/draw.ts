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
import type { LayerSpecification } from "maplibre-gl";
import {
  LOOK,
  over,
  pictureFor,
  sceneFor,
  sharedOf,
  withoutPicture,
} from "../../src/data/pictures.ts";
import { hospitals, PICTURES } from "../../src/data/this-site.ts";
import { CIRCLE, DRAWING, SCALES, type Scene } from "../../src/rules/picture.ts";

const { values, positionals } = parseArgs({
  options: { map: { type: "string", default: ".cache/philippines.mbtiles" } },
  allowPositionals: true,
});
const only = new Set(positionals.map(Number));
const wanted = withoutPicture(hospitals, PICTURES).filter(({ id }) => !only.size || only.has(id));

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

// The sizes in a look are for the first scale. A map from further out has smaller dots, so all that is
// drawn on it is larger. Their own type is too deep for TypeScript to follow into the browser.
function sized(layers: LayerSpecification[], scale: number): object[] {
  const by = SCALES[0] / scale;
  const larger = (value: unknown) => (typeof value === "number" ? value * by : value);
  return layers.map((layer) => {
    if (layer.type === "line") {
      const width = layer.paint?.["line-width"];
      // After the way it grows come pairs of a zoom and a width.
      const wide = Array.isArray(width)
        ? width.map((value: unknown, i) => (i > 3 && i % 2 === 0 ? larger(value) : value))
        : larger(width);
      return { ...layer, paint: { ...layer.paint, "line-width": wide } };
    }
    if (layer.type !== "symbol") return layer;
    return {
      ...layer,
      layout: { ...layer.layout, "text-size": larger(layer.layout?.["text-size"]) },
      paint: { ...layer.paint, "text-halo-width": larger(layer.paint?.["text-halo-width"]) },
    };
  });
}

async function drawAll() {
  const { tile, zooms } = openMap(values.map);
  const { server, url } = await serve(tile);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(url);
    const looks = SCALES.map((scale) => ({
      scale,
      around: sized(LOOK.around, scale),
      inside: sized(LOOK.inside, scale),
    }));
    const maps = await page.evaluateHandle(
      async ({ url, looks, size, taken, zooms }) => {
        const { Map: LibraryMap, setWorkerUrl } = (await import(
          `${url}/library/maplibre-gl.mjs`
        )) as typeof Library;
        setWorkerUrl(`${url}/library/maplibre-gl-worker.mjs`);
        document.fonts.add(
          await new FontFace("Ours", `url(${url}/font)`, { weight: "400 700" }).load(),
        );
        const mapOf = async (layers: object[], scale: number) => {
          const box = document.createElement("div");
          box.style.cssText = `width: ${size.width / scale}px; height: ${size.height / scale}px`;
          document.body.append(box);
          const map = new LibraryMap({
            container: box,
            style: {
              version: 8,
              sources: {
                osm: { type: "vector", tiles: [`${url}/tile/{z}/{x}/{y}`], ...zooms },
                middle: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
              },
              layers: layers as Library.StyleSpecification["layers"],
            },
            pixelRatio: scale,
            fadeDuration: 0,
            interactive: false,
            attributionControl: false,
            canvasContextAttributes: { preserveDrawingBuffer: true },
          });
          await map.once("load");
          return map;
        };
        const made = new Map<number, { around: Library.Map; inside: Library.Map }>();
        for (const { scale, around, inside } of looks) {
          const map = await mapOf(around, scale);
          // Unseen, and last, because a name gives way to what is above it.
          for (const [i, [left, top, width, height]] of taken.entries()) {
            const [wide, high] = [Math.ceil(width / scale), Math.ceil(height / scale)];
            map.addImage(`taken${i}`, new ImageData(wide, high));
            map.addLayer({
              id: `taken${i}`,
              type: "symbol",
              source: "middle",
              layout: {
                "icon-image": `taken${i}`,
                "icon-allow-overlap": true,
                "icon-offset": [
                  (left + width / 2 - size.width / 2) / scale,
                  (top + height / 2 - size.height / 2) / scale,
                ],
              },
            });
          }
          made.set(scale, { around: map, inside: await mapOf(inside, scale) });
        }
        return made;
      },
      { url, looks, size: DRAWING, taken: LOOK.taken, zooms },
    );
    // Says which of the places for the visitor is the first that is not in the water.
    const show = (scene: Scene) =>
      maps.evaluate(async (maps, { center, zoom, scale, you }) => {
        const both = maps.get(scale);
        if (!both) throw new Error("There is no map of that scale.");
        const faults: string[] = [];
        for (const map of [both.around, both.inside]) {
          const listening = map.on("error", ({ error }) => faults.push(error.message));
          await map
            .getSource<Library.GeoJSONSource>("middle")
            ?.setData({ type: "Point", coordinates: [center.lon, center.lat] });
          map.jumpTo({ center, zoom });
          map.triggerRepaint();
          await map.once("idle");
          listening.unsubscribe();
        }
        if (faults.length) throw new Error(faults.join(", "));
        const { inside } = both;
        if (!inside.queryRenderedFeatures().some(({ source }) => source === "osm"))
          throw new Error("The map has nothing there.");
        const dry = (around: number) =>
          you.findIndex(
            ({ x, y }) =>
              !inside.queryRenderedFeatures(
                [
                  [(x - around) / scale, (y - around) / scale],
                  [(x + around) / scale, (y + around) / scale],
                ],
                { layers: ["water"] },
              ).length,
          );
        // Clear of all water, or else only not in it.
        const clear = dry(30);
        return clear < 0 ? dry(6) : clear;
      }, scene);
    const save = (scale: number, over: string) =>
      maps.evaluate(
        async (maps, { scale, over, behind, look, circle, size }) => {
          const both = maps.get(scale);
          const whole = new OffscreenCanvas(size.width, size.height);
          const pen = whole.getContext("2d");
          if (!both || !pen) throw new Error("There is nothing to draw with.");
          const put = async (drawing: string, x = 0, y = 0) => {
            const image = new Image();
            image.src = `data:image/svg+xml,${encodeURIComponent(drawing)}`;
            await image.decode();
            pen.drawImage(image, x, y);
          };
          pen.drawImage(both.around.getCanvas(), 0, 0, size.width, size.height);
          await put(behind);
          pen.save();
          pen.beginPath();
          pen.arc(circle.x, circle.y, circle.r + 1, 0, 2 * Math.PI);
          pen.clip();
          pen.drawImage(both.inside.getCanvas(), 0, 0, size.width, size.height);
          pen.restore();
          await put(over);
          // The best that is light enough.
          const pack = async (
            [left, width]: [number, number],
            [wide, high]: [number, number],
            type: string,
            mostBytes: number,
          ) => {
            const cut = new OffscreenCanvas(wide, high);
            const to = cut.getContext("2d");
            if (!to) throw new Error("There is nothing to draw with.");
            to.imageSmoothingQuality = "high";
            to.drawImage(whole, left, 0, width, size.height, 0, 0, wide, high);
            for (let quality = 90; quality > 0; quality -= 5) {
              const blob = await cut.convertToBlob({ type, quality: quality / 100 });
              if (blob.size > mostBytes) continue;
              const bytes = new Uint8Array(await blob.arrayBuffer());
              return {
                data: btoa(Array.from(bytes, (one) => String.fromCharCode(one)).join("")),
                quality,
              };
            }
            throw new Error("No picture of it is light enough.");
          };
          const page = await pack(
            [0, size.width],
            [look.width * look.scale, look.height * look.scale],
            "image/webp",
            look.mostBytes,
          );
          const { left, width, height, mostBytes } = look.shared;
          await put(look.mark.draw, look.mark.x, look.mark.y);
          pen.font = "500 16px Ours";
          const { credit } = look;
          const [from, bottom] = [left + width - credit.width, size.height];
          pen.fillStyle = "#ffffffd9";
          pen.fillRect(from, bottom - credit.height, credit.width, credit.height);
          pen.fillStyle = "#3c4043";
          pen.textAlign = "center";
          pen.fillText(credit.words, from + credit.width / 2, bottom - 10);
          return {
            page,
            shared: await pack([left, width], [width, height], "image/jpeg", mostBytes),
          };
        },
        {
          scale,
          over,
          behind: LOOK.behind,
          look: {
            width: LOOK.width,
            height: LOOK.height,
            scale: LOOK.scale,
            mostBytes: LOOK.mostBytes,
            shared: LOOK.shared,
            mark: LOOK.mark,
            credit: LOOK.credit,
          },
          circle: CIRCLE,
          size: DRAWING,
        },
      );
    mkdirSync(PICTURES, { recursive: true });
    const wet: number[] = [];
    for (const hospital of wanted) {
      const { id, name } = hospital;
      const file = pictureFor(hospital, hospitals);
      const scene = sceneFor(hospital, hospitals);
      if (!scene || !file) continue;
      const draw = async () => {
        const dry = await show(scene);
        if (dry < 0) wet.push(id);
        const you = scene.you[dry] ?? scene.you[0];
        return save(scene.scale, over(scene, you));
      };
      const { page, shared } = await draw().catch((cause: unknown) => {
        throw new Error(`There is no picture of ${id}, ${name}.`, { cause });
      });
      for (const old of globSync(`${id}-*.{webp,jpg}`, { cwd: PICTURES }))
        rmSync(join(PICTURES, old));
      for (const [to, { data }] of [
        [file, page],
        [sharedOf(file), shared],
      ] as const)
        writeFileSync(join(PICTURES, to), Buffer.from(data, "base64"));
      console.log(`${file}: ${name}, quality ${page.quality} and ${shared.quality}`);
    }
    if (wet.length) console.log(`The visitor stands in the water at ${wet.join(", ")}.`);
  } finally {
    await browser.close();
    server.close();
  }
}

const started = performance.now();
if (wanted.length) await drawAll();
const seconds = (performance.now() - started) / 1000;
const left = withoutPicture(hospitals, PICTURES).length;
console.log(
  `Drew ${wanted.length} pictures in ${seconds.toFixed(0)} seconds. ${left} checked places have none.`,
);
