import { expect, test } from "@playwright/test";
import { allowLocation, comeBack, expectSound, PASIG, useOwnNetwork } from "./page.ts";

test.beforeEach(useOwnNetwork);

// The tags have the address of the live site, so the same file is asked for here.
const here = (address: string | null) => new URL(address ?? "", "https://tarcare.com").pathname;

test("the logo, the icons and the picture for a chat load, with the size that the page says", async ({
  page,
}) => {
  for (const address of ["/", "/hospitals/659/"]) {
    await page.goto(address);
    const tag = (name: string) =>
      page.locator(`meta[property="og:image${name}"]`).getAttribute("content");
    const icon = (type: string) => page.locator(`link[rel="icon"][type="${type}"]`);
    const files = [
      { file: here(await icon("image/png").getAttribute("href")), width: 96, type: "image/png" },
      {
        file: here(await tag("")),
        width: Number(await tag(":width")),
        // A hospital has a picture of its own.
        type: address === "/" ? "image/png" : "image/jpeg",
      },
      // An iPhone asks for it by this name.
      { file: "/apple-touch-icon.png", width: 180, type: "image/png" },
    ];
    for (const { file, width, type } of files) {
      const response = await page.request.get(file);
      expect(response.status(), file).toBe(200);
      expect(response.headers()["content-type"]).toBe(type);
      if (/^\/(_astro|pictures)\//.test(file))
        expect(response.headers()["cache-control"]).toContain("immutable");
      const size = await page.evaluate(async (file) => {
        const image = new Image();
        image.src = file;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }, file);
      expect(size, file).toEqual([width, width === 1200 ? 630 : width]);
    }
    expect([await tag(":width"), await tag(":height")]).toEqual(["1200", "630"]);
    const drawing = await page.request.get(here(await icon("image/svg+xml").getAttribute("href")));
    expect(drawing.status()).toBe(200);
    expect(drawing.headers()["content-type"]).toContain("image/svg+xml");
    const logo = page.getByRole("banner").getByRole("img", { name: "TarCare" });
    await expect(logo).toBeVisible();
    await expect(logo).not.toHaveJSProperty("naturalWidth", 0);
  }
});

test("a short link shows a chat app the same words as the page of the hospital", async ({
  request,
}) => {
  const page = await (await request.get("/hospitals/659/")).text();
  const short = await (await request.get("/h/659")).text();
  expect(short).toBe(page);
  expect(short).toMatch(
    /<meta property="og:title" content="[^"]*World Citi Medical Center, Quezon City/,
  );
  expect(short).toContain('<meta property="og:url" content="https://tarcare.com/hospitals/659/">');
});

test("on a computer, the end of the page is one line", async ({ page }) => {
  for (const width of [1200, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const middles = await page.locator("footer p").evaluateAll((all) =>
      all.map((one) => {
        const { top, bottom } = one.getBoundingClientRect();
        return (top + bottom) / 2;
      }),
    );
    expect(middles).toHaveLength(3);
    expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(2);
  }
});

test("on a computer, two columns become one when large text leaves no room for both", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const boxOf = async (part: string) => {
    const box = await page.locator(part).boundingBox();
    if (!box) throw new Error(`${part} does not show.`);
    return box;
  };
  const isBeside = async (first: string, second: string) => {
    const { x, width } = await boxOf(first);
    return x + width <= (await boxOf(second)).x;
  };
  const addresses = {
    "/": ["#start-title", "#my-hmo"],
    "/er/": ["#start-title", ".form"],
    results: ["#stay", "#results"],
    "/er/#near=here": ["#stay", "#results"],
  } as const;
  for (const [address, [first, second]] of Object.entries(addresses)) {
    if (address === "results") await comeBack(page);
    else await page.goto(address);
    if (address === "/er/") await allowLocation(page, PASIG);
    await expect(page.locator(second)).toBeVisible();
    expect(await isBeside(first, second), address).toBe(true);
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    expect(await isBeside(first, second), address).toBe(false);
    // One is above the other, and the first is in view without scrolling.
    const { y, height } = await boxOf(first);
    expect(y + height, address).toBeLessThanOrEqual((await boxOf(second)).y);
    expect(y + height, address).toBeLessThan(800);
    await expectSound(page);
  }
});
