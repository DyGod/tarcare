import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";
import {
  allowLocation,
  comeBack,
  expectNothingCutOff,
  expectSound,
  near,
  PASIG,
  PASIG_ER,
  startTitle,
  watchAddresses,
} from "./page.ts";

const TILES = "https://tiles.openfreemap.org";

/** The few parts of a protocol buffer that a vector tile is made of. */
const number = (value: number): number[] =>
  value > 127 ? [(value & 127) | 128, ...number(value >>> 7)] : [value];
const field = (id: number, value: number | number[] | string): number[] => {
  if (typeof value === "number") return [id << 3, ...number(value)];
  const bytes = [...Buffer.from(value)];
  return [(id << 3) | 2, ...number(bytes.length), ...bytes];
};
/** One layer with one thing in it: a point (1), lines (2) or an area (3). */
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
/** A tile that is all water, with a town and four roads over it. Moves count double in a tile. */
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
/**
 * Answers for the tile server, so that no test depends on it. A test cannot answer what a worker asks
 * for in WebKit, so there the tile is in the address, and the worker comes without our own rules, which
 * block such an address. The page keeps them.
 */
async function answerTiles(context: BrowserContext) {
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

const CUYO = { latitude: 10.85, longitude: 121.01 };
const EL_NIDO = { latitude: 11.18, longitude: 119.39 };
/** Next to a hospital and an infirmary that have the same position. */
const CAUAYAN = { latitude: 16.919, longitude: 121.7688 };
const show = (page: Page) => page.getByRole("button", { name: "Show map" });
const map = (page: Page) => page.getByRole("region", { name: "Map of hospitals" });
const pins = (page: Page) => map(page).locator(".pin");
const rows = (page: Page) => page.locator("#places > li");
const chosen = (page: Page) => page.locator("#chosen");
const again = (page: Page) => map(page).getByRole("button", { name: "Try again" });
const FAILED = "The map did not load. The list still works.";
const isDrawn = async (page: Page) => {
  await expect(pins(page).first()).toBeVisible();
  await expect(page.locator("#map-text")).toBeEmpty();
};
async function openMap(page: Page, at = PASIG) {
  await comeBack(page, at);
  await show(page).click();
  await isDrawn(page);
}
/** Which row and which pin are marked, by number. */
const marked = (page: Page) =>
  page
    .locator('#places .num[aria-current="true"], .pin[aria-current="true"]')
    .evaluateAll((all) => all.map(({ textContent }) => textContent).sort());
/** What the page does now with the pointer in the middle of a pin. */
const isOnTop = (page: Page, name: RegExp) =>
  pins(page)
    .and(page.getByRole("button", { name }))
    .evaluate((pin) => {
      const { x, y, width, height } = pin.getBoundingClientRect();
      return pin.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });

/** New screens take no tap for a moment, and a click that waits would scroll the page. */
const settled = (page: Page) => expect(page.locator("html.settling")).toHaveCount(0);
const box = (one: Locator) =>
  one.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { left, right, top, bottom };
  });
type Box = Awaited<ReturnType<typeof box>>;
const touch = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test.beforeEach(({ context }) => answerTiles(context));
// The library can still be asking for something when a test ends.
test.afterEach(({ context }) => context.unrouteAll({ behavior: "ignoreErrors" }));

test("nothing of the map loads before the tap, and then all pins match the list", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  const addresses = watchAddresses(page);
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(500);
  expect(asked.filter((one) => /map|openfree/i.test(one))).toEqual([]);

  await expect(page.getByText("The map is from OpenFreeMap.")).toBeVisible();
  await show(page).click();
  await expect(map(page)).toBeFocused();
  await isDrawn(page);
  const names = await rows(page).getByRole("heading").allTextContents();
  const labels = await pins(page).evaluateAll((all) => all.map(({ ariaLabel }) => ariaLabel));
  expect(names.length).toBeGreaterThan(5);
  for (const [i, name] of names.entries())
    expect(labels[i]).toMatch(new RegExp(`^${i + 1}( Infirmary)?\\. ${RegExp.escape(name)}, \\d`));
  expect(labels.slice(names.length)).toEqual([
    expect.stringMatching(`^ER\\. ${PASIG_ER}, 1\\.\\d\\skm, Level 3$`),
  ]);
  await expect(pins(page).filter({ hasText: /^ER$/ })).toBeInViewport();
  await expect(map(page).getByText("You", { exact: true })).toBeInViewport();
  for (const name of ["OpenStreetMap", "OpenMapTiles", "OpenFreeMap"])
    await expect(map(page).getByRole("link", { name })).toBeInViewport({ ratio: 1 });
  // Its licence asks for the sign too.
  await expect(map(page)).toContainText("© OpenMapTiles");
  await expectSound(page);

  // Only OpenFreeMap is asked, and not for the exact position. Our own rules block nothing we need.
  const outside = (await addresses()).filter((one) => /14\.5605|121\.0765/.test(one));
  expect(outside).toEqual([]);
  const origins = new Set(asked.map((one) => new URL(one).origin));
  expect([...origins].sort()).toEqual([new URL(page.url()).origin, TILES]);
  expect(errors).toEqual([]);
});

test("a pin and its row are marked together, by pointer and by keyboard", async ({ page }) => {
  await openMap(page);
  await pins(page).nth(1).click();
  expect(await marked(page)).toEqual(["2", "2"]);
  const name = (await rows(page).nth(1).getByRole("heading").textContent()) ?? "";
  await expect(chosen(page).getByRole("heading", { name })).toBeFocused();
  await expect(chosen(page).getByRole("link", { name: `Directions to ${name}` })).toBeVisible();
  await expect(chosen(page).getByRole("link", { name: `Call ${name}` })).toBeVisible();
  await expect(chosen(page)).toContainText(/Checked \d+ \w+/);
  await expect(chosen(page).locator(".num")).toHaveText("2");
  await expect(rows(page).nth(1)).toBeInViewport();
  await expect.poll(() => isOnTop(page, /^2\. /)).toBe(true);
  await expectSound(page);

  // One that is outside the part in view.
  const far = rows(page).nth(7);
  await far.scrollIntoViewIfNeeded();
  await far.getByRole("button", { name: /^8\. Show .+ on the map$/ }).click();
  expect(await marked(page)).toEqual(["8", "8"]);
  await expect(pins(page).nth(7)).toBeInViewport({ ratio: 1 });
  await expect.poll(() => isOnTop(page, /^8\. /)).toBe(true);

  await page.getByRole("button", { name: "Close this hospital" }).press("Enter");
  expect(await marked(page)).toEqual([]);
  await expect(far.getByRole("button")).toBeFocused();

  // Tab stops at one pin, and the arrows go to the others.
  await expect(pins(page).and(page.locator('[tabindex="0"]'))).toHaveText("8");
  await pins(page).nth(7).focus();
  for (let i = 0; i < 4; i += 1) await page.keyboard.press("ArrowRight");
  await expect(pins(page).nth(11)).toBeFocused();
  await expect.poll(() => isOnTop(page, /^12( Infirmary)?\. /)).toBe(true);
  await page.keyboard.press("Enter");
  expect(await marked(page)).toEqual(["12", "12"]);
  await expect(chosen(page).getByRole("heading")).toBeFocused();
  await page.getByRole("button", { name: "Close this hospital" }).press("Enter");
  await expect(pins(page).nth(11)).toBeFocused();
});

test("the ER that is not in the list opens from its pin", async ({ page }) => {
  await openMap(page);
  await pins(page).filter({ hasText: /^ER$/ }).click();
  expect(await marked(page)).toEqual(["ER"]);
  await expect(chosen(page).getByText("Nearest ER")).toBeVisible();
  await expect(chosen(page).locator(".num")).toHaveText("ER");
  await expect(chosen(page).getByRole("link", { name: `Directions to ${PASIG_ER}` })).toBeVisible();
});

test("Back and Close leave the list where it was, without a new search", async ({ page }) => {
  let searches = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/nearby")) searches += 1;
  });
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await settled(page);
  await page.evaluate(() => {
    scrollTo(0, 40);
  });
  const before = await page.evaluate(() => scrollY);
  for (const close of [
    () => page.goBack(),
    () => page.getByRole("button", { name: "Close map" }).click(),
  ]) {
    await settled(page);
    await show(page).click();
    await isDrawn(page);
    await settled(page);
    await close();
    await expect(map(page)).toBeHidden();
    await expect(show(page)).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(before);
    await expect(
      rows(page)
        .first()
        .getByRole("link", { name: /^Directions/ }),
    ).toBeVisible();
  }

  // Someone who went down the list with the map open stays there.
  await page.goForward();
  await isDrawn(page);
  await rows(page)
    .nth(9)
    .getByRole("button", { name: /^10\. / })
    .click();
  await page.goBack();
  await expect(rows(page).nth(9)).toBeInViewport();
  await expect(rows(page).nth(9).getByRole("heading")).toBeFocused();
  expect(searches).toBe(1);

  await show(page).click();
  await page.getByRole("button", { name: /Change HMO or place$/ }).click();
  await expect(startTitle(page)).toBeVisible();
  await expect(map(page)).toBeHidden();
});

test("a refresh opens the map again, and Back then closes it", async ({ page }) => {
  await openMap(page);
  await page.reload();
  await isDrawn(page);
  expect(await page.evaluate(() => JSON.stringify([history.state, localStorage]))).not.toMatch(
    /14\.5605|121\.0765/,
  );
  await page.goBack();
  await expect(map(page)).toBeHidden();
  await expect(near(page, "you")).toBeVisible();
});

for (const [what, broken] of [
  ["the library is missing", "**/_astro/drawn-map*"],
  ["its worker is missing", "**/_astro/maplibre-gl-worker*"],
  ["the tile server is down", `${TILES}/**`],
  ["every tile is missing", `${TILES}/planet/**`],
] as const)
  test(`when ${what}, the list works and the map can be tried again`, async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName === "webkit" && what === "every tile is missing", "See answerTiles");
    await comeBack(page);
    const block = async (route: Route) => {
      // On a real network it fails after the map has drawn its last frame.
      await new Promise((done) => setTimeout(done, 1_000));
      await route.abort();
    };
    await context.route(broken, block);
    await show(page).click();
    await expect(page.getByText(FAILED)).toBeVisible();
    await expect(pins(page)).toHaveCount(0);
    await expect(
      rows(page)
        .first()
        .getByRole("link", { name: /^Directions/ }),
    ).toBeVisible();
    await expect(rows(page).first().getByRole("link", { name: /^Call/ })).toBeVisible();
    await expect(rows(page).first().getByRole("button")).toBeHidden();
    await expectSound(page);
    await again(page).click();
    await expect(page.getByText(FAILED)).toBeVisible();
    await context.unroute(broken, block);
    await again(page).press("Enter");
    await isDrawn(page);
  });

test("a slow map says so, then gives up, and the list works all the time", async ({
  page,
  context,
}) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await context.route(`${TILES}/**`, () => undefined);
  await page.clock.install();
  await show(page).click();
  await expect(map(page).getByText("Loading the map")).toBeVisible();
  await rows(page).first().getByRole("button").click();
  await expect(chosen(page).getByRole("link", { name: /^Directions/ })).toBeVisible();
  await page.clock.runFor(5_000);
  await expect(page.getByText("Still loading the map. The list works without it.")).toBeVisible();
  await expectSound(page);
  await page.clock.runFor(10_000);
  await expect(page.getByText(FAILED)).toBeVisible();
  await expect(again(page)).toBeVisible();
});

test("without a signal, saved results offer no map, and a lost signal is explained", async ({
  page,
}) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.context().setOffline(true);
  await show(page).click();
  await expect(page.getByText(FAILED)).toBeVisible();
  await page.reload();
  await expect(page.locator("#saved")).toBeVisible();
  await expect(show(page)).toBeHidden();
  await expect(map(page)).toBeHidden();
});

test("with less movement asked for, the map jumps instead of sliding", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openMap(page);
  const pin = pins(page).nth(9);
  const place = () => pin.evaluate((one) => one.style.transform);
  const before = await place();
  await rows(page).nth(9).getByRole("button").click();
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
  const after = await place();
  expect(after).not.toBe(before);
  await page.waitForTimeout(600);
  expect(await place()).toBe(after);
});

test("a closer infirmary has a pin that says so, and so does a typed place", async ({ page }) => {
  await comeBack(page, CUYO);
  await show(page).click();
  await isDrawn(page);
  await expect(pins(page)).toHaveText(["1 Infirmary", "ER"]);
  await expect(pins(page).first()).toHaveAccessibleName(/^1 Infirmary\. Cuyo District Hospital, /);
  await page.getByRole("button", { name: /Change HMO or place$/ }).click();
  await page.getByRole("button", { name: /^My place/ }).click();
  await page.getByRole("textbox", { name: "Type a place" }).fill("cubao");
  await page.locator("#spots button").first().click();
  await expect(near(page, "Cubao")).toBeVisible();
  await show(page).click();
  await isDrawn(page);
  await expect(map(page).getByText("Cubao", { exact: true })).toBeInViewport();
});

test("the nearest ER alone also has a map", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.goto("/");
  await page.getByRole("button", { name: "Nearest ER now" }).click();
  await show(page).click();
  await isDrawn(page);
  await expect(pins(page)).toHaveText(["1 ER"]);
  const directions = rows(page).getByRole("link", { name: `Directions to ${PASIG_ER}` });
  await directions.click({ trial: true });
  await pins(page).click();
  await expect(chosen(page).getByRole("link", { name: `Call ${PASIG_ER}` })).toBeVisible();
  await expectSound(page);
});

test("the map fits a small screen with text at twice the size", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await comeBack(page);
  for (const size of ["100%", "150%", "200%"]) {
    await page.evaluate((text) => (document.documentElement.style.fontSize = text), size);
    await show(page).click();
    await isDrawn(page);
    await expect(page.locator("#map-box")).toBeInViewport({ ratio: 0.3 });
    await rows(page).nth(1).getByRole("button").click();
    await expect(chosen(page).getByRole("link", { name: /^Directions/ })).toBeInViewport();
    await expectNothingCutOff(page);
    await expectSound(page);
    await page.getByRole("button", { name: "Close map" }).click();
  }
});

test("roads and towns are drawn, and every pin is at its own place", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/fonts/")) fonts.push(decodeURI(request.url()));
  });
  await openMap(page);
  // Letters are only asked for when there is a town to name.
  expect(fonts).toEqual([`${TILES}/fonts/Noto Sans Bold/0-255.pbf`]);
  const colors = await page.evaluate(() => {
    const tokens = getComputedStyle(document.documentElement);
    return ["--map-road", "--map-water"].map((name) => tokens.getPropertyValue(name).trim());
  });
  const png = (await map(page).screenshot()).toString("base64");
  // Our own rules for the site do not let it read a picture like this.
  const blank = await page.context().newPage();
  const counts = await blank.evaluate(
    async ([image, wanted]) => {
      const response = await fetch(`data:image/png;base64,${image}`);
      const picture = await createImageBitmap(await response.blob());
      const canvas = new OffscreenCanvas(picture.width, picture.height).getContext("2d");
      canvas?.drawImage(picture, 0, 0);
      const { data = [] } = canvas?.getImageData(0, 0, picture.width, picture.height) ?? {};
      return wanted.map((color) => {
        const rgb = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
        let count = 0;
        for (let i = 0; i < data.length; i += 4)
          if (rgb.every((value, k) => Math.abs(value - (data[i + k] ?? 0)) < 4)) count += 1;
        return count;
      });
    },
    [png, colors] as const,
  );
  for (const count of counts) expect(count).toBeGreaterThan(500);

  const placeOf = async (within: Locator) => {
    const link = within.getByRole("link", { name: /^Directions/, includeHidden: true });
    const at = new URL((await link.getAttribute("href")) ?? "").searchParams.get("destination");
    const [latitude = 0, longitude = 0] = (at ?? "").split(",").map(Number);
    return { latitude, longitude };
  };
  const places = [];
  for (const row of await rows(page).all()) places.push(await placeOf(row));
  places.push(await placeOf(page.locator("#risk")));
  /** Where a place is on a flat map of the world. */
  const flat = ({ latitude, longitude }: typeof PASIG) => ({
    x: longitude / 360,
    y: -Math.asinh(Math.tan((latitude * Math.PI) / 180)) / (2 * Math.PI),
  });
  const you = await box(map(page).locator(".you"));
  const dot = { x: (you.left + you.right) / 2, y: (you.top + you.bottom) / 2 };
  const here = flat(PASIG);
  const offsets = [];
  for (const [i, place] of places.entries()) {
    const { left, bottom } = await box(pins(page).nth(i));
    const { x, y } = flat(place);
    offsets.push({ is: [left - dot.x, bottom - dot.y], should: [x - here.x, y - here.y] });
  }
  const far = offsets.toSorted(
    (a, b) => Math.hypot(...b.should.map(Number)) - Math.hypot(...a.should.map(Number)),
  )[0];
  const scale = Math.hypot(...(far?.is ?? [])) / Math.hypot(...(far?.should ?? []));
  for (const { is, should } of offsets)
    for (const [i, value] of is.entries())
      expect(Math.abs(value - (should[i] ?? 0) * scale)).toBeLessThan(3);
});

for (const [width, height] of [
  [360, 640],
  [320, 568],
  [360, 480],
  [360, 400],
  [568, 320],
  // The same as 360 by 640 with text at twice the size.
  [180, 320],
] as const)
  test(`on ${width} by ${height}, the map, the list and the card can all be used`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await expect(map(page)).toBeInViewport({ ratio: 0.3 });
    await expect(page.locator("#map-box")).toBeInViewport({ ratio: 0.3 });
    await settled(page);
    // The map must not take every drag, or the page cannot be scrolled.
    await rows(page).last().scrollIntoViewIfNeeded();
    expect(
      await page.evaluate(() => {
        const side = document.elementFromPoint(innerWidth / 2, innerHeight * 0.75);
        return side?.closest("#map") === null;
      }),
    ).toBe(true);
    for (const i of [7, 1]) {
      await rows(page).nth(i).getByRole("button").click();
      await expect(chosen(page).getByRole("heading")).toBeFocused();
      const pin = new RegExp(`^${i + 1}( Infirmary)?\\. `);
      // There, the card alone fills the screen.
      if (width > 180) await expect.poll(() => isOnTop(page, pin)).toBe(true);
      await chosen(page).getByRole("link").last().click({ trial: true });
      await settled(page);
    }
    await expectSound(page);
  });

test("two places at one position have two pins that can be read and tapped", async ({ page }) => {
  await openMap(page, CAUAYAN);
  const [er, infirmary] = [pins(page).nth(0), pins(page).nth(1)];
  await expect(er).toHaveText("1 ER");
  await expect(infirmary).toHaveText("2 Infirmary");
  expect(touch(await box(er), await box(infirmary))).toBe(false);
  await settled(page);
  for (const [i, pin] of [infirmary, er].entries()) {
    await pin.click();
    expect(await marked(page)).toContain(["2 Infirmary", "1 ER"][i]);
  }
});

test("no pin hides who is where, or the buttons of the map", async ({ page }) => {
  for (const at of [EL_NIDO, CUYO]) {
    await openMap(page, at);
    const you = await box(map(page).getByText("You", { exact: true }));
    for (const pin of await pins(page).all()) expect(touch(you, await box(pin))).toBe(false);
  }
  for (const name of ["Zoom in", "Close map"]) {
    const button = map(page).getByRole("button", { name });
    const target = await box(button);
    await pins(page)
      .first()
      .evaluate((pin, { left, top }) => {
        pin.style.translate = "";
        const now = pin.getBoundingClientRect();
        pin.style.translate = `${left - now.left}px ${top - now.top}px`;
      }, target);
    expect(touch(target, await box(pins(page).first()))).toBe(true);
    await button.click({ trial: true });
  }
});

const going = "going back with the keyboard never lands behind the ";
for (const what of ["nearest ER", "map"])
  test(going + what, async ({ page, browserName }) => {
    if (what === "map") await openMap(page);
    else await comeBack(page);
    await expect(near(page, "you")).toBeVisible();
    await settled(page);
    await page.locator("footer a").last().focus();
    for (let i = 0; i < 100; i += 1) {
      const stop = await page.evaluate(() => {
        const focused = document.activeElement;
        if (!focused || focused.closest(".side")) return "done";
        // A link can go on to a second line.
        const [first = new DOMRect()] = focused.getClientRects();
        const { x, y, width, height } = first;
        const top = document.elementFromPoint(x + width / 2, y + height / 2);
        return focused.contains(top) ? "seen" : focused.outerHTML;
      });
      if (stop === "done") {
        expect(i).toBeGreaterThan(8);
        return;
      }
      expect(stop).toBe("seen");
      // Safari goes past links without Option.
      await page.keyboard.press(browserName === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab");
    }
    throw new Error("The keyboard never got back to the top");
  });

test("a map that gives up leaves the list where it was, and says so there", async ({
  page,
  context,
}) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await context.route(`${TILES}/**`, () => undefined);
  await page.clock.install();
  const asked = page.waitForRequest(`${TILES}/planet`);
  await show(page).click();
  await asked;
  const row = rows(page).nth(8);
  await row.evaluate((one) => {
    one.scrollIntoView();
  });
  const { top } = await box(row);
  await page.clock.runFor(15_000);
  await expect(page.getByText(FAILED)).toBeInViewport({ ratio: 1 });
  await expect(again(page)).toBeInViewport({ ratio: 1 });
  expect(Math.abs((await box(row)).top - top)).toBeLessThan(2);
  // The rows have other buttons now, so a tap that was on its way does nothing.
  await expect(page.locator("html.settling")).toHaveCount(1);
});

test("a slow connection gets the time it needs for the library", async ({ page, context }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  const { promise: slow, resolve: send } = Promise.withResolvers<undefined>();
  await context.route("**/_astro/maplibre-gl-worker*", async (route) => {
    await slow;
    await route.fallback();
  });
  await page.clock.install();
  await show(page).click();
  await page.clock.runFor(40_000);
  await expect(page.getByText("Still loading the map. The list works without it.")).toBeVisible();
  send(undefined);
  await isDrawn(page);
});

test("a tile that never comes leaves a gap, and the rest of the map shows", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName === "webkit", "See answerTiles");
  // In Pasig, one tile can be all of the map.
  await comeBack(page, EL_NIDO);
  await expect(show(page)).toBeVisible();
  let tiles = 0;
  await context.route(`${TILES}/planet/**`, (route) => {
    tiles += 1;
    return tiles === 1 ? undefined : route.fallback();
  });
  await page.clock.install();
  await show(page).click();
  await expect.poll(() => tiles).toBeGreaterThan(1);
  await page.clock.runFor(10_000);
  await expect(page.getByText("Still loading the map.")).toBeVisible();
  // The library and the other tiles still need real time, so not all of it is skipped.
  await expect(page.locator("#map-text")).not.toContainText("loading", { timeout: 10_000 });
  await isDrawn(page);
});

test("a map closed while it loads leaves nothing behind", async ({ page, context }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  const { promise: slow, resolve: send } = Promise.withResolvers<undefined>();
  await context.route("**/_astro/maplibre-gl-worker*", async (route) => {
    await slow;
    await route.fallback();
  });
  for (let i = 0; i < 2; i += 1) {
    await settled(page);
    const asked = page.waitForRequest("**/_astro/maplibre-gl-worker*");
    await show(page).click();
    await asked;
    await settled(page);
    await page.goBack();
  }
  await page.goForward();
  send(undefined);
  await isDrawn(page);
  expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(1);
  await page.goBack();
  await expect(page.locator("#map-box")).toBeEmpty();
  await expect.poll(() => page.workers().length).toBe(0);
});

test("after a refresh without a location, Back does not ask for the place again", async ({
  page,
  context,
}) => {
  await openMap(page);
  await context.clearPermissions();
  await page.reload();
  const place = page.getByRole("textbox", { name: "Type a place" });
  await place.fill("cubao");
  await page.locator("#spots button").first().click();
  await expect(near(page, "Cubao")).toBeVisible();
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
  await expect(place).toBeHidden();
});

test("the chosen row stays in view when the phone is turned", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openMap(page);
  await rows(page).nth(8).getByRole("button").click();
  for (const [width, height] of [
    [740, 360],
    [360, 740],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(rows(page).nth(8).getByRole("heading")).toBeInViewport({ ratio: 1 });
    for (const name of [/^Directions to /, /^Call /, /^Details of /])
      await expect(chosen(page).getByRole("link", { name })).toBeInViewport({ ratio: 1 });
    await expect.poll(() => isOnTop(page, /^9( Infirmary)?\. /)).toBe(true);
  }
});

/** What may not be covered, and what covers. The credit and the card stand at the bottom of the map. */
const COVERS =
  "#stay, #map-close, #map-me, .maplibregl-ctrl-group, .map-foot > p, #chosen:not([hidden])";
const controls = (page: Page) => page.locator("#map-close, #map-me, .maplibregl-ctrl-group");
const dot = (page: Page) => map(page).locator(".you");
const word = (page: Page) => map(page).getByText("You", { exact: true });
const boxes = async (all: Locator) => Promise.all((await all.all()).map(box));
/** Once the map has stopped, says what of the person and one pin is hidden. */
async function hidden(page: Page, pin: Locator) {
  const before = await box(pin);
  await page.waitForTimeout(100);
  if ((await box(pin)).left !== before.left) return "The map still moves";
  const frame = await box(page.locator("#map-box"));
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const covers = await boxes(page.locator(COVERS));
  const wrong: string[] = [];
  for (const [name, one] of [
    ["dot", dot(page)],
    ["word", word(page)],
    ["pin", pin],
  ] as const) {
    const { left, right, top, bottom } = await box(one);
    const isInside =
      left >= Math.max(0, frame.left) &&
      top >= Math.max(0, frame.top) &&
      right <= Math.min(width, frame.right) &&
      bottom <= Math.min(height, frame.bottom);
    if (!isInside || covers.some((cover) => touch(cover, { left, right, top, bottom })))
      wrong.push(name);
  }
  return wrong.join();
}
const expectBoth = (page: Page, pin: Locator) =>
  expect.poll(() => hidden(page, pin), { timeout: 5000 }).toBe("");
const chosenPin = (page: Page) => map(page).locator('.pin[aria-current="true"]');
const erPin = (page: Page) => map(page).locator(".pin.er");
/** How far apart the person and a pin are on the screen, which tells how close the map is. */
async function apart(page: Page, pin: Locator) {
  const [a, b] = [await box(dot(page)), await box(pin)];
  return Math.hypot((a.left + a.right) / 2 - b.left, (a.top + a.bottom) / 2 - b.bottom);
}
const topOf = async (one: Locator) => (await box(one)).top;
/** Many hospitals to the north and east of it, where the buttons are. */
const CALOOCAN = { latitude: 14.6507, longitude: 120.9668 };
const NORTH_OF_EL_NIDO = { latitude: 11.1956, longitude: 119.4075 };

for (const height of [553, 629])
  test(`on 375 by ${height}, closing the card goes back to the chosen row`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height });
    await openMap(page);
    await settled(page);
    const row = rows(page).nth(14);
    await row.evaluate((one) => {
      one.scrollIntoView({ block: "center" });
    });
    const before = await topOf(row);
    await row.getByRole("button").click();
    await expectBoth(page, chosenPin(page));
    await page.getByRole("button", { name: "Close this hospital" }).click();
    expect(Math.abs((await topOf(row)) - before)).toBeLessThan(2);
    await expect(row.getByRole("button")).toBeFocused();

    // The same when the whole map is closed.
    await row.getByRole("button").click();
    await page.getByRole("button", { name: "Close map" }).click();
    await expect(row.getByRole("heading")).toBeFocused();
    await expect(row.getByRole("heading")).toBeInViewport({ ratio: 1 });
  });

test("Back from the page of a hospital, and a refresh, bring back what was chosen", async ({
  page,
}) => {
  await openMap(page);
  await settled(page);
  const row = rows(page).nth(8);
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button").click();
  await expectBoth(page, chosenPin(page));
  const name = (await row.getByRole("heading").textContent()) ?? "";
  const before = await topOf(row);
  const distance = await apart(page, chosenPin(page));
  for (const leave of [
    async () => {
      await chosen(page)
        .getByRole("link", { name: /^Details of/ })
        .click();
      await expect(page).toHaveURL(/hospitals/);
      await page.goBack();
    },
    () => page.reload(),
  ]) {
    await leave();
    await isDrawn(page);
    await expect(chosen(page).getByRole("heading", { name })).toBeFocused();
    expect(await marked(page)).toEqual(["9", "9"]);
    await expectBoth(page, chosenPin(page));
    expect(Math.abs((await topOf(row)) - before)).toBeLessThan(2);
    expect(Math.abs((await apart(page, chosenPin(page))) - distance)).toBeLessThan(3);
    expect(await page.evaluate(() => JSON.stringify(history.state))).not.toMatch(
      /14\.5605|121\.0765/,
    );
  }
  await page.getByRole("button", { name: "Close this hospital" }).click();
  await expect(row.getByRole("button")).toBeFocused();
  await page.reload();
  await isDrawn(page);
  await expect(chosen(page)).toBeHidden();
});

for (const [width, height] of [
  [360, 640],
  [360, 740],
  [740, 360],
] as const)
  test(`on ${width} by ${height}, every choice shows the person and the hospital`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await settled(page);
    for (const i of [0, 3, 14]) {
      await rows(page).nth(i).getByRole("button").click();
      await expectBoth(page, chosenPin(page));
    }
    await page.getByRole("button", { name: "Close this hospital" }).click();

    // Also from far away.
    const zoomOut = map(page).getByRole("button", { name: "Zoom out" });
    for (let i = 0; i < 12 && (await zoomOut.isEnabled()); i += 1) {
      // Not click(), which waits for a button that was switched off just now.
      await zoomOut.evaluate((button: HTMLElement) => {
        button.click();
      });
      await page.waitForTimeout(350);
    }
    expect(await apart(page, erPin(page))).toBeLessThan(10);
    await rows(page).nth(3).getByRole("button").click();
    await expectBoth(page, chosenPin(page));
    expect(await apart(page, chosenPin(page))).toBeGreaterThan(30);
  });

test("a map that a finger dragged away comes back", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test drag with a finger");
  await page.setViewportSize({ width: 360, height: 740 });
  await openMap(page);
  await settled(page);
  const touchscreen = await page.context().newCDPSession(page);
  const flick = async () => {
    // Above the card.
    const y = (await topOf(page.locator("#map-box"))) + 120;
    const send = (
      type: "touchStart" | "touchMove" | "touchEnd",
      points: { x: number; y: number }[],
    ) => touchscreen.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    await send("touchStart", [{ x: 40, y }]);
    for (let i = 1; i <= 8; i += 1) await send("touchMove", [{ x: 40 + i * 35, y }]);
    await send("touchEnd", []);
    await page.waitForTimeout(700);
  };
  const me = map(page).getByRole("button", { name: "Show me on the map" });
  const isGone = async () => {
    const { right } = await box(page.locator("#map-box"));
    return (await box(dot(page))).left > right;
  };
  for (let i = 0; i < 4; i += 1) await flick();
  expect(await isGone()).toBe(true);
  await me.click();
  await expectBoth(page, erPin(page));

  await rows(page).nth(3).getByRole("button").click();
  await expectBoth(page, chosenPin(page));
  for (let i = 0; i < 4; i += 1) await flick();
  expect(await isGone()).toBe(true);
  await me.click();
  await expectBoth(page, chosenPin(page));
  const { left, right, top, bottom } = await box(me);
  expect(Math.min(right - left, bottom - top)).toBeGreaterThanOrEqual(44);
});

test("the number of a pin and the word at the person can both be read", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  // The last one is where a pin stands right under the person, so the word has to give way.
  const aboveAPin = { latitude: 11.2156, longitude: 119.4075 };
  for (const at of [NORTH_OF_EL_NIDO, EL_NIDO, CAUAYAN, aboveAPin]) {
    await openMap(page, at);
    await settled(page);
    const first = pins(page).first();
    // The dot takes no taps, so for a moment it does, to see which of the two is on top.
    const isNumberSeen = await first.evaluate((pin) => {
      const you = document.querySelector<HTMLElement>(".you");
      if (you) you.style.pointerEvents = "auto";
      const { left, top, height } = pin.getBoundingClientRect();
      const seen = [6, 12, 18].every((x) =>
        pin.contains(document.elementFromPoint(left + x, top + height / 2)),
      );
      if (you) you.style.pointerEvents = "";
      return seen;
    });
    expect(isNumberSeen).toBe(true);
    const you = await box(word(page));
    for (const pin of await boxes(pins(page))) expect(touch(you, pin)).toBe(false);
  }
});

test("the buttons of the map stay clear of the credit and the card", async ({ page }) => {
  for (const [width, height] of [
    [360, 640],
    [360, 740],
    [740, 360],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openMap(page, CAUAYAN);
    await rows(page).first().getByRole("button").click();
    await expect(chosen(page)).toBeVisible();
    const others = await boxes(page.locator(".map-foot > p, #chosen"));
    for (const button of await boxes(controls(page)))
      expect(others.filter((one) => touch(one, button))).toEqual([]);
  }
});

for (const [width, height] of [
  [360, 740],
  [390, 844],
  [768, 1024],
] as const)
  test(`on ${width} by ${height}, no pin starts under a button`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const at of [PASIG, CALOOCAN]) {
      await openMap(page, at);
      const frame = await box(page.locator("#map-box"));
      const inView = (await boxes(pins(page))).filter((pin) => touch(pin, frame));
      expect(inView.length).toBeGreaterThan(0);
      for (const button of await boxes(controls(page)))
        expect(inView.filter((pin) => touch(pin, button))).toEqual([]);
    }
  });

test("the first view comes back when the screen changes, unless the person moved it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await openMap(page, NORTH_OF_EL_NIDO);
  for (const [width, height] of [
    [360, 640],
    [760, 800],
    [740, 360],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    // The map gets its new size a moment after the screen does.
    await expect(async () => {
      await page.locator("#map-box").evaluate((one) => {
        one.scrollIntoView({ block: "end" });
      });
      expect(await hidden(page, erPin(page))).toBe("");
    }).toPass({ timeout: 5000 });
  }
  // As close as it would have been from the start.
  const now = await apart(page, erPin(page));
  await page.reload();
  await isDrawn(page);
  await settled(page);
  await expectBoth(page, erPin(page));
  expect(Math.abs((await apart(page, erPin(page))) - now)).toBeLessThan(3);
  const { left, bottom } = await box(page.locator("#map-box"));
  await page.mouse.move(left + 60, bottom - 60);
  await page.mouse.down();
  await page.mouse.move(left + 200, bottom - 60, { steps: 5 });
  await page.mouse.up();
  const middle = async () => {
    const [frame, you] = [await box(page.locator("#map-box")), await box(dot(page))];
    return you.left - (frame.left + frame.right) / 2;
  };
  // It slides on for a while.
  let before = NaN;
  await expect(async () => {
    const last = before;
    before = await middle();
    expect(before).toBe(last);
  }).toPass({ intervals: [200], timeout: 5000 });
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.waitForTimeout(300);
  expect(Math.abs((await middle()) - before)).toBeLessThan(2);
});

test("the wheel cannot take the map so far away that all pins are one", async ({ page }) => {
  await openMap(page, NORTH_OF_EL_NIDO);
  await settled(page);
  const { left, right, top, bottom } = await box(page.locator("#map-box"));
  await page.mouse.move((left + right) / 2, (top + bottom) / 2);
  const before = await apart(page, erPin(page));
  for (let i = 0; i < 30; i += 1) {
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(500);
  const after = await apart(page, erPin(page));
  expect(after).toBeLessThan(before);
  expect(after).toBeGreaterThan(12);
});

test("a double click on a pin only chooses it, and the card of the ER is red", async ({ page }) => {
  await openMap(page);
  await settled(page);
  await erPin(page).click();
  await expectBoth(page, chosenPin(page));
  const once = await apart(page, chosenPin(page));
  const directions = chosen(page).getByRole("link", { name: /^Directions/ });
  const red = await page.evaluate(() => {
    const swatch = document.createElement("i");
    swatch.style.color = "var(--red)";
    document.body.append(swatch);
    const { color } = getComputedStyle(swatch);
    swatch.remove();
    return color;
  });
  await expect(directions).toHaveCSS("background-color", red);
  await page.getByRole("button", { name: "Close this hospital" }).click();
  // Without the card, the map has another size.
  await expect(chosen(page)).toBeHidden();
  await page.waitForTimeout(300);
  await settled(page);
  // The map moves away under the second click.
  const { left, right, top, bottom } = await box(erPin(page));
  await page.mouse.move((left + right) / 2, (top + bottom) / 2);
  for (const clickCount of [1, 2]) {
    await page.mouse.down({ clickCount });
    await page.mouse.up({ clickCount });
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(700);
  await expectBoth(page, chosenPin(page));
  expect(Math.abs((await apart(page, chosenPin(page))) - once)).toBeLessThan(3);
  await rows(page).nth(1).getByRole("button").click();
  await expect(directions).not.toHaveCSS("background-color", red);
});

const risk = (page: Page) => page.locator("#risk");
const tarsier = (page: Page) => page.locator("#perch");

for (const [width, height, stays] of [
  [360, 740, true],
  [375, 553, true],
  [1280, 800, true],
  [740, 360, false],
  [360, 400, false],
] as const)
  test(`on ${width} by ${height}, the nearest ER ${stays ? "stays" : "goes by"}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await comeBack(page);
    for (const isOpen of [false, true]) {
      if (isOpen) await show(page).click();
      if (isOpen) await isDrawn(page);
      await settled(page);
      await rows(page)
        .last()
        .evaluate((one) => {
          one.scrollIntoView({ block: "end" });
        });
      await expect(rows(page).last()).toBeInViewport({ ratio: 0.9 });
      if (!stays) await expect(risk(page)).not.toBeInViewport();
      else {
        await expect(risk(page)).toBeInViewport({ ratio: 1 });
        await expect(page.locator("#asked")).toBeInViewport({ ratio: 1 });
        for (const name of [`Directions to ${PASIG_ER}`, `Call ${PASIG_ER}`]) {
          const way = risk(page).getByRole("link", { name });
          await way.click({ trial: true });
          const { left, right, top, bottom } = await box(way);
          expect(Math.min(right - left, bottom - top)).toBeGreaterThanOrEqual(44);
        }
        // Half of the screen is left for the list and the map.
        const { left, bottom } = await box(page.locator("#stay"));
        if (left < 24) expect(bottom).toBeLessThan(height / 2);
      }
      await page.evaluate(() => {
        scrollTo(0, 0);
      });
      await expectSound(page);
    }
  });

test("at the end of a page beside the map, the map is not behind the nearest ER", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 600 });
  await openMap(page);
  await settled(page);
  await rows(page).last().getByRole("button").click();
  await page.evaluate(() => {
    scrollTo(0, document.body.scrollHeight);
  });
  await expectBoth(page, chosenPin(page));
  for (const button of await boxes(controls(page)))
    expect(touch(button, await box(page.locator("#stay")))).toBe(false);
});

test("the pin of the nearest ER is a square, larger than the others", async ({ page }) => {
  await openMap(page);
  const { left, right, top, bottom } = await box(erPin(page));
  expect(Math.abs(right - left - (bottom - top))).toBeLessThan(1);
  const other = await box(pins(page).first());
  expect(bottom - top).toBeGreaterThan(other.bottom - other.top);
});

test("the pin and the card of an ER in the list say its number", async ({ page }) => {
  await openMap(page, EL_NIDO);
  await expect(erPin(page)).toHaveText("2 ER");
  await expect(erPin(page)).toHaveAccessibleName(/^2 ER\. .+, 4\d\.\d\skm, Level 1$/);
  await settled(page);
  await erPin(page).click();
  await expect(chosen(page).locator(".num")).toHaveText("2");
});

test("the tarsier only comes to a list without a match", async ({ page }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await expect(tarsier(page)).toBeHidden();
});

/** How far down the first hospital was before the tarsier came to these lists. */
for (const [where, at, width, height, limit] of [
  ["El Nido", NORTH_OF_EL_NIDO, 360, 740, 769],
  ["El Nido", NORTH_OF_EL_NIDO, 768, 1024, 480],
  ["El Nido", NORTH_OF_EL_NIDO, 1280, 800, 213],
  ["Cauayan", CAUAYAN, 360, 740, 494],
  ["Cauayan", CAUAYAN, 768, 1024, 357],
  ["Cauayan", CAUAYAN, 1280, 800, 213],
] as const)
  test(`in ${where} on ${width} by ${height}, the tarsier pushes nothing down`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await comeBack(page, at);
    await expect(page.getByRole("heading", { name: /^No Maxicare hospital/ })).toBeVisible();
    await expect(tarsier(page)).toBeInViewport({ ratio: 1 });
    await expect(tarsier(page)).toHaveAttribute("aria-hidden", "true");
    await expect(tarsier(page)).toHaveCSS("pointer-events", "none");
    expect(await topOf(rows(page).first())).toBeLessThanOrEqual(limit);
    const sits = await box(tarsier(page));
    for (const other of await boxes(page.locator("#risk, #closer:visible, header h1")))
      expect(touch(sits, other)).toBe(false);
    await show(page).click();
    await isDrawn(page);
    await expect(tarsier(page)).toBeHidden();
  });

for (const [width, height] of [
  [375, 553],
  [375, 629],
] as const)
  test(`on ${width} by ${height}, the nearest ER covers nothing of the map with a card open`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    for (const at of [NORTH_OF_EL_NIDO, PASIG]) {
      await openMap(page, at);
      await settled(page);
      await erPin(page).click();
      await expectBoth(page, chosenPin(page));
      const stay = await box(page.locator("#stay"));
      for (const button of await boxes(controls(page))) expect(touch(button, stay)).toBe(false);
      for (const name of [/^Directions to /, /^Call /])
        await expect(chosen(page).getByRole("link", { name })).toBeInViewport({ ratio: 1 });
    }
  });

test("a map that is half behind the nearest ER shows both in the other half", async ({ page }) => {
  await page.setViewportSize({ width: 414, height: 500 });
  await openMap(page, NORTH_OF_EL_NIDO);
  await settled(page);
  await erPin(page).click();
  await expectBoth(page, chosenPin(page));
});

for (const [width, height] of [
  [667, 331],
  [640, 360],
  // An ER with a long name takes much of a narrow screen, and so does its card.
  [320, 640],
] as const)
  test(`on ${width} by ${height}, the buttons of a tall card are on screen`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.route("**/api/nearby", async (route) => {
      const response = await route.fetch();
      const answer = (await response.json()) as { er: { name: string }; places: object[] };
      answer.er.name = "Rizal Provincial Hospital System Casimiro A. Ynares Sr. Memorial Hospital";
      await route.fulfill({ response, json: answer });
    });
    await openMap(page);
    await settled(page);
    await erPin(page).click();
    for (const name of [/^Directions to /, /^Call /])
      await expect(chosen(page).getByRole("link", { name })).toBeInViewport({ ratio: 1 });
  });
