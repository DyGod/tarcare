// Draws the icon of the site, and the picture that a chat app shows with any link to it, from our own
// tarsier, colours and font. After a change of any of these, run it, look at the files and commit them.
// Usage: pnpm looks
import { readFileSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { chromium } from "@playwright/test";

const read = (file: string) => readFileSync(file, "utf8");
const icon = read("tools/looks/icon.svg");

const drawings = [
  {
    file: "src/components/icon.png",
    // Google asks for more than 48.
    ...{ width: 96, height: 96, colors: 64 },
    body: `<div class="icon">${icon}</div>`,
  },
  {
    // An iPhone looks for this name by itself, and rounds the corners.
    file: "public/apple-touch-icon.png",
    ...{ width: 180, height: 180, colors: 64 },
    body: `<div class="icon square">${icon}</div>`,
  },
  {
    file: "src/components/preview.png",
    ...{ width: 1200, height: 630, colors: 64 },
    // Some apps cut a square from the middle, so all that matters is there.
    body: `
      <div class="scene">${read("src/components/scene.svg")}</div>
      <div class="preview">
        <div class="tarsier">${read("src/components/tarsier.svg")}</div>
        <div class="board"><b>TarCare</b><p>Find the nearest hospital<br />that lists your HMO</p></div>
      </div>`,
  },
];

const looks = `
  body { background: none; }
  .icon { overflow: hidden; border-radius: 20%; background: var(--plum); }
  .square { border-radius: 0; }
  .preview { display: grid; align-content: end; justify-items: center; height: 100vh; }
  .tarsier { width: 430px; margin: 0 0 -10px 58px; }
  .board {
    position: relative;
    padding: 18px 90px 48px;
    border: 6px solid var(--plum);
    border-bottom: 0;
    border-radius: 48px 48px 0 0;
    background: var(--white);
    font-weight: 800;
    line-height: 1.12;
    text-align: center;
  }
  .board b { font-size: 140px; }
  .board p { font-size: 54px; }`;

const styles = ["tokens", "base", "page"].map(
  (name) => `<link rel="stylesheet" href="/src/styles/${name}.css" />`,
);

function part(type: string, data: Uint8Array) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}

// A browser saves every pixel with its full colour, which is three times as heavy. These drawings are
// flat, so the colours that most pixels have are enough, and the edges take the nearest one.
function pngOf(pixels: Buffer, { width, colors }: { width: number; colors: number }) {
  const colorAt = (i: number) => pixels.readUInt32BE(i * 4);
  const counts = new Map<number, number>();
  for (let i = 0; i < pixels.length / 4; i++)
    counts.set(colorAt(i), (counts.get(colorAt(i)) ?? 0) + 1);
  const all = [...counts].sort(([, a], [, b]) => b - a).map(([color]) => color);
  const kept = all.slice(0, colors);
  const parts = (color: number) => [24, 16, 8, 0].map((by) => (color >>> by) & 255);
  const far = (a: number, b: number) => {
    const other = parts(b);
    return parts(a).reduce((sum, value, i) => sum + (value - (other[i] ?? 0)) ** 2, 0);
  };
  const place = new Map(
    all.map((color) => {
      const fars = kept.map((one) => far(color, one));
      return [color, fars.indexOf(Math.min(...fars))];
    }),
  );
  const height = pixels.length / 4 / width;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  // One byte for each pixel, which is a place in the list of colours.
  header.set([8, 3], 8);
  const rows = Buffer.alloc((width + 1) * height);
  for (let i = 0; i < width * height; i++)
    rows[i + Math.floor(i / width) + 1] = place.get(colorAt(i)) ?? 0;
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    part("IHDR", header),
    part("PLTE", Buffer.from(kept.flatMap((color) => parts(color).slice(0, 3)))),
    part("tRNS", Buffer.from(kept.map((color) => color & 255))),
    part("IDAT", deflateSync(rows, { level: 9 })),
    part("IEND", Buffer.alloc(0)),
  ]);
}

const browser = await chromium.launch();
try {
  for (const { file, body, ...size } of drawings) {
    const page = await browser.newPage({ viewport: size });
    // There is no server. The browser gets every file from here.
    await page.route("http://tarcare.test/**", (route) => {
      const { pathname } = new URL(route.request().url());
      const html = `<!doctype html>${styles.join("")}<style>${looks}</style>${body}`;
      return route.fulfill(
        pathname === "/" ? { contentType: "text/html", body: html } : { path: `.${pathname}` },
      );
    });
    await page.goto("http://tarcare.test/");
    await page.evaluate(() => document.fonts.ready);
    const shot = (await page.screenshot({ omitBackground: true })).toString("base64");
    const pixels = await page.evaluate(async (shot) => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d");
      canvas?.drawImage(image, 0, 0);
      const { data = [] } = canvas?.getImageData(0, 0, image.width, image.height) ?? {};
      return Array.from(data, (value) => String.fromCharCode(value)).join("");
    }, shot);
    const png = pngOf(Buffer.from(pixels, "latin1"), size);
    writeFileSync(file, png);
    console.log(`${file}: ${(png.length / 1000).toFixed(1)} KB`);
  }
} finally {
  await browser.close();
}
