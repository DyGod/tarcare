import { expect, test, type BrowserContext, type Page } from "@playwright/test";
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
/** A vector tile that is all water, in place of the real ones. */
const WATER = Buffer.from(
  "1a200a057761746572121218032 20e0900001a8040000080 40ff3f000f2880207802".replaceAll(" ", ""),
  "hex",
);
/** Answers for the tile server, so that no test depends on it. */
async function answerTiles(context: BrowserContext) {
  await context.route(`${TILES}/**`, (route) => {
    const headers = { "Access-Control-Allow-Origin": "*" };
    if (route.request().url() !== `${TILES}/planet`) return route.fulfill({ headers, body: WATER });
    const tiles = [`${TILES}/planet/{z}/{x}/{y}.pbf`];
    return route.fulfill({ headers, json: { tilejson: "3.0.0", tiles, minzoom: 0, maxzoom: 14 } });
  });
}

const CUYO = { latitude: 10.85, longitude: 121.01 };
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
async function openMap(page: Page) {
  await comeBack(page);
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
      return document.elementFromPoint(x + width / 2, y + height / 2) === pin;
    });

test.beforeEach(({ context }) => answerTiles(context));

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
  await expectSound(page);

  // Only OpenFreeMap is asked, and not for the exact position. Our own rules block nothing we need.
  const outside = (await addresses()).filter((one) => /14\.5605|121\.0765/.test(one));
  expect(outside).toEqual([]);
  const origins = new Set(asked.map((one) => new URL(one).origin));
  expect([...origins].sort()).toEqual(["http://localhost:8788", TILES]);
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
  await expect(chosen(page).getByRole("link", { name: `Directions to ${PASIG_ER}` })).toBeVisible();
});

test("Back and Close leave the list where it was, without a new search", async ({ page }) => {
  let searches = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/nearby")) searches += 1;
  });
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  // A new screen takes no tap for a moment, and a click that waits would scroll the page.
  const settled = () => expect(page.locator("html.settling")).toHaveCount(0);
  await settled();
  await page.evaluate(() => {
    scrollTo(0, 40);
  });
  const before = await page.evaluate(() => scrollY);
  for (const close of [
    () => page.goBack(),
    () => page.getByRole("button", { name: "Close map" }).click(),
  ]) {
    await settled();
    await show(page).click();
    await isDrawn(page);
    await settled();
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
  ["its styles are missing", "**/_astro/map.*.css"],
  ["the tile server is down", `${TILES}/**`],
  ["every tile is missing", `${TILES}/planet/**`],
] as const)
  test(`when ${what}, the list works and the map can be tried again`, async ({ page, context }) => {
    await comeBack(page);
    await context.route(broken, (route) => route.abort());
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
    await context.unroute(broken);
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
  await openMap(page);
  for (const size of ["100%", "150%", "200%"]) {
    await page.evaluate((text) => (document.documentElement.style.fontSize = text), size);
    await rows(page).nth(1).getByRole("button").click();
    await expect(chosen(page).getByRole("link", { name: /^Directions/ })).toBeInViewport();
    await expectNothingCutOff(page);
    await expectSound(page);
  }
});
