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
  showHospitals,
  startTitle,
  watchAddresses,
} from "./page.ts";
import { answerTiles, TILES } from "./tiles.ts";

const CUYO = { latitude: 10.85, longitude: 121.01 };
const EL_NIDO = { latitude: 11.18, longitude: 119.39 };
// Next to a hospital and an infirmary that have the same position.
const CAUAYAN = { latitude: 16.919, longitude: 121.7688 };
const show = (page: Page) => page.getByRole("button", { name: "Show map" });
const map = (page: Page) => page.getByRole("region", { name: "Map of hospitals" });
const pins = (page: Page) => map(page).locator(".pin");
const rows = (page: Page) => page.locator("#places > li");
const chosen = (page: Page) => page.locator("#chosen");
const again = (page: Page) => map(page).getByRole("button", { name: "Try again" });
const FAILED = "The map did not load. The list still works.";
const drawer = (page: Page) => page.locator("#results");
const bar = (page: Page) => page.getByRole("button", { name: /^Show (all \d+|less)$/ });
// A row far down can be reached once the drawer is up. Beside the map there is no bar.
async function pullUp(page: Page) {
  await settled(page);
  if (!(await bar(page).isVisible()) || (await bar(page).textContent())?.includes("less")) return;
  await bar(page).click();
  await isStill(drawer(page));
}
async function chooseRow(page: Page, i: number) {
  await pullUp(page);
  await rows(page).nth(i).getByRole("button").click();
}
const isStill = (one: Locator) =>
  expect(async () => {
    const before = await box(one);
    await one.page().waitForTimeout(60);
    expect(await box(one)).toEqual(before);
  }).toPass();
const credit = (page: Page) => page.locator("#map-credit");
const isDrawn = async (page: Page) => {
  await expect(pins(page).first()).toBeVisible();
  await expect(page.locator("#map-text")).toBeEmpty();
};
async function openMap(page: Page, at = PASIG) {
  await comeBack(page, at);
  await show(page).click();
  await isDrawn(page);
}
const marked = (page: Page) =>
  page
    .locator('#places .num[aria-current="true"], .pin[aria-current="true"]')
    .evaluateAll((all) => all.map(({ textContent }) => textContent).sort());
// What the page does now with the pointer in the middle of a pin.
const isOnTop = (page: Page, name: RegExp) =>
  pins(page)
    .and(page.getByRole("button", { name }))
    .evaluate((pin) => {
      const { x, y, width, height } = pin.getBoundingClientRect();
      return pin.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });

// The name of a hospital, which leads to its page.
const NOT_A_WAY = /^(?!Directions|Call)/;

// New screens take no tap for a moment, and a click that waits would scroll the page.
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

  await show(page).click();
  await expect(map(page)).toBeFocused();
  await isDrawn(page);
  const names = await rows(page).getByRole("heading").allTextContents();
  const labels = await pins(page).evaluateAll((all) => all.map(({ ariaLabel }) => ariaLabel));
  expect(names.length).toBeGreaterThan(5);
  for (const [i, name] of names.entries())
    expect(labels[i]).toMatch(new RegExp(`^${i + 1}( Inf)?\\. ${RegExp.escape(name)}, \\d`));
  expect(labels.slice(names.length)).toEqual([
    expect.stringMatching(`^ER\\. ${PASIG_ER}, 1\\.\\d\\skm, Level 2$`),
  ]);
  await expect(pins(page).filter({ hasText: /^ER$/ })).toBeInViewport();
  await expect(map(page).getByText("You", { exact: true })).toBeInViewport();
  for (const name of ["OpenStreetMap", "OpenMapTiles", "OpenFreeMap"])
    await expect(credit(page).getByRole("link", { name })).toBeInViewport({ ratio: 1 });
  // Its licence asks for the sign too.
  await expect(credit(page)).toContainText("© OpenMapTiles");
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
  await pullUp(page);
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
  await expect.poll(() => isOnTop(page, /^12( Inf)?\. /)).toBe(true);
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
  await chooseRow(page, 9);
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
  await chooseRow(page, 9);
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
  await expect(pins(page)).toHaveText(["1 Inf", "ER"]);
  await expect(pins(page).first()).toHaveAccessibleName(/^1 Inf\. Cuyo District Hospital, /);
  await page.getByRole("button", { name: /Change HMO or place$/ }).click();
  await page.getByRole("button", { name: /^My place/ }).click();
  await page.getByRole("textbox", { name: "Type a place" }).fill("cubao");
  await page.locator("#spots button").first().click();
  await showHospitals(page);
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

// Such as the end of "Mandaluyong City".
const expectWholeTowns = async (page: Page) => {
  const cutOff = await page
    .locator("#places .meta")
    .evaluateAll((all) => all.filter((one) => one.scrollWidth > one.clientWidth).length);
  expect(cutOff).toBe(0);
};

test("the map fits a small screen with text at twice the size", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await comeBack(page);
  for (const size of ["100%", "150%", "200%"]) {
    await page.evaluate((text) => (document.documentElement.style.fontSize = text), size);
    await show(page).click();
    await isDrawn(page);
    await chooseRow(page, 1);
    // With the largest text, the card scrolls.
    await chosen(page)
      .getByRole("link", { name: /^Directions/ })
      .click({ trial: true });
    await expectNothingCutOff(page);
    await expectWholeTowns(page);
    await expectSound(page);
    await page.getByRole("button", { name: "Close this hospital" }).click();
    await settled(page);
    await page.getByRole("button", { name: "Close map" }).click();
  }
});

for (const [width, height] of [
  [360, 740],
  [390, 664],
  [390, 550],
] as const)
  test(`on ${width} by ${height} with text at twice the size, the card keeps its buttons in view`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await comeBack(page);
    await expect(show(page)).toBeVisible();
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await show(page).click();
    await isDrawn(page);
    for (const i of [0, 2]) {
      await chooseRow(page, i);
      const card = chosen(page);
      for (const name of [/^Directions to /, /^Call /])
        await expect(card.getByRole("link", { name })).toBeInViewport({ ratio: 1 });
      const [name, ways] = [await box(card.locator("h3")), await box(card.locator(".ways"))];
      const line = await card
        .locator("h3")
        .evaluate((element) => parseFloat(getComputedStyle(element).lineHeight));
      expect(ways.top - name.top).toBeGreaterThanOrEqual(line);
      await expectSound(page);
      // The rest scrolls, and the buttons stay.
      await card.locator("small").scrollIntoViewIfNeeded();
      await expect(card.locator("[data-phone]")).toBeInViewport();
      await expect(card.getByRole("link", { name: /^Call / })).toBeInViewport({ ratio: 1 });
      await card.getByRole("button", { name: "Close this hospital" }).click();
    }
  });

test("with large text, the card of a hospital without a phone number still shows that", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await comeBack(page);
  const without = rows(page).filter({ has: page.locator("[data-no-phone]:not([hidden])") });
  const hospital = await without.first().getByRole("heading").innerText();
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await show(page).click();
  await isDrawn(page);
  await pullUp(page);
  await rows(page).filter({ hasText: hospital }).getByRole("button").click();
  await expect(chosen(page).locator("[data-no-phone] .icon")).toBeInViewport({ ratio: 1 });
  await expect(chosen(page).getByRole("link", { name: /^Directions to / })).toBeInViewport({
    ratio: 1,
  });
  await expectNothingCutOff(page);
});

// How many dots of a picture have each of our colours, as it is on the screen.
async function countColors(page: Page, picture: Buffer, names: string[]) {
  const colors = await page.evaluate((all) => {
    const tokens = getComputedStyle(document.documentElement);
    return all.map((name) => tokens.getPropertyValue(name).trim());
  }, names);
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
    [picture.toString("base64"), colors] as const,
  );
  await blank.close();
  return counts;
}

test("a line leads from the person to the chosen hospital, also after the map opens again", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openMap(page);
  // Halfway between the two. Nothing else on the map of the tests is plum there.
  const plumHalfway = async (pin: Locator) => {
    await isStill(pin);
    const [from, to] = [await box(dot(page)), await box(pin)];
    const x = (from.left + from.right + to.left + to.right) / 4;
    const y = (from.top + from.bottom + to.top + to.bottom) / 4;
    const clip = { x: x - 30, y: y - 30, width: 60, height: 60 };
    const [count = 0] = await countColors(page, await page.screenshot({ clip }), ["--plum"]);
    return count;
  };
  const pin = pins(page).nth(2);
  await chooseRow(page, 2);
  await expect.poll(() => plumHalfway(pin)).toBeGreaterThan(25);
  await page.getByRole("button", { name: "Close map" }).click();
  await settled(page);
  await show(page).click();
  await isDrawn(page);
  await expect.poll(() => plumHalfway(pin)).toBe(0);
  await chooseRow(page, 2);
  await expect.poll(() => plumHalfway(pin)).toBeGreaterThan(25);
  await page.getByRole("button", { name: "Close this hospital" }).click();
  await expect.poll(() => plumHalfway(pin)).toBe(0);
});

test("roads and towns are drawn, and every pin is at its own place", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/fonts/")) fonts.push(decodeURI(request.url()));
  });
  // On a phone, too little of the map is free to count its roads.
  await page.setViewportSize({ width: 1280, height: 800 });
  await openMap(page);
  // Letters are only asked for when there is a town to name.
  expect(fonts).toEqual([`${TILES}/fonts/Noto Sans Bold/0-255.pbf`]);
  const counts = await countColors(page, await map(page).screenshot(), [
    "--map-road",
    "--map-water",
  ]);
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
  const flat = ({ latitude, longitude }: typeof PASIG) => ({
    x: longitude / 360,
    y: -Math.asinh(Math.tan((latitude * Math.PI) / 180)) / (2 * Math.PI),
  });
  const you = await box(map(page).locator(".you"));
  const dot = { x: (you.left + you.right) / 2, y: (you.top + you.bottom) / 2 };
  const here = flat(PASIG);
  const offsets = [];
  for (const [i, place] of places.entries()) {
    const corner = await cornerOf(pins(page).nth(i));
    const { x, y } = flat(place);
    offsets.push({ is: [corner.x - dot.x, corner.y - dot.y], should: [x - here.x, y - here.y] });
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
  // The same as 360 by 640, and by 740, with the browser's own text at twice the size.
  [180, 320],
  [180, 370],
] as const)
  test(`on ${width} by ${height}, the map, the list and the card can all be used`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await settled(page);
    await map(page).getByRole("button", { name: "Close map" }).click({ trial: true });
    await expectWholeTowns(page);
    for (const i of [7, 1]) {
      await chooseRow(page, i);
      await expect(chosen(page).getByRole("heading")).toBeFocused();
      const pin = new RegExp(`^${i + 1}( Inf)?\\. `);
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
  await expect(infirmary).toHaveText("2 Inf");
  expect(touch(await box(er), await box(infirmary))).toBe(false);
  await settled(page);
  for (const [i, pin] of [infirmary, er].entries()) {
    await pin.click();
    expect(await marked(page)).toContain(["2 Inf", "1 ER"][i]);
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
    if (what === "map") await rows(page).last().getByRole("button").focus();
    else await page.locator("footer a").last().focus();
    for (let i = 0; i < 100; i += 1) {
      const stop = await page.evaluate(() => {
        const focused = document.activeElement;
        if (!focused || focused.closest(".stay")) return "done";
        // A link can go on to a second line.
        const [first = new DOMRect()] = focused.getClientRects();
        const { x, y, width, height } = first;
        // The middle of the map can be behind the list. All around its buttons, it is free.
        if (focused.matches("canvas")) {
          const free = document.querySelector("#map-free")?.getBoundingClientRect() ?? first;
          const at = document.elementFromPoint(x + 4, free.y + free.height / 2);
          return at?.closest("#map-box") ? "seen" : focused.outerHTML;
        }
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
  await pullUp(page);
  const row = rows(page).nth(8);
  await row.evaluate((one) => {
    one.scrollIntoView();
  });
  // The rows have other buttons then, so a tap that was on its way does nothing.
  await page.evaluate((failed) => {
    new MutationObserver((_, one) => {
      if (document.querySelector("#map-text")?.textContent !== failed) return;
      one.disconnect();
      document.body.dataset.settling = String(document.documentElement.matches(".settling"));
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true });
  }, FAILED);
  await page.clock.runFor(15_000);
  await expect(page.locator("body")).toHaveAttribute("data-settling", "true");
  await expect(page.getByText(FAILED)).toBeInViewport({ ratio: 1 });
  await expect(again(page)).toBeInViewport({ ratio: 1 });
  await expect(row.getByRole("heading")).toBeInViewport({ ratio: 1 });
  await expect(rows(page).nth(6).getByRole("heading")).not.toBeInViewport();
});

// The worker of the library only comes once the answer is called.
async function holdWorker(context: BrowserContext) {
  const { promise: slow, resolve: send } = Promise.withResolvers<undefined>();
  await context.route("**/_astro/maplibre-gl-worker*", async (route) => {
    await slow;
    await route.fallback();
  });
  return () => {
    send(undefined);
  };
}

test("a slow connection gets the time it needs for the library", async ({ page, context }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  const send = await holdWorker(context);
  await page.clock.install();
  await show(page).click();
  await page.clock.runFor(40_000);
  await expect(page.getByText("Still loading the map. The list works without it.")).toBeVisible();
  send();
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
  const send = await holdWorker(context);
  for (let i = 0; i < 2; i += 1) {
    await settled(page);
    const asked = page.waitForRequest("**/_astro/maplibre-gl-worker*");
    await show(page).click();
    await asked;
    await settled(page);
    await page.goBack();
  }
  await page.goForward();
  send();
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
  await chooseRow(page, 8);
  for (const [width, height] of [
    [740, 360],
    [360, 740],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(rows(page).nth(8).getByRole("heading")).toBeInViewport({ ratio: 1 });
    for (const name of [/^Directions to /, /^Call /, NOT_A_WAY])
      await expect(chosen(page).getByRole("link", { name })).toBeInViewport({ ratio: 1 });
    await expect.poll(() => isOnTop(page, /^9( Inf)?\. /)).toBe(true);
  }
});

test("a card of the first row or of the ER keeps its buttons when the phone is turned", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await openMap(page);
  for (const open of [rows(page).first().getByRole("button"), erPin(page)]) {
    await settled(page);
    await open.click();
    await page.setViewportSize({ width: 740, height: 360 });
    for (const name of [/^Directions to /, /^Call /])
      await expect(chosen(page).getByRole("link", { name })).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 390, height: 664 });
    await page.getByRole("button", { name: "Close this hospital" }).click();
    // The ER can be outside the part in view for the first row.
    await map(page).getByRole("button", { name: "Show me on the map" }).click();
    await expectBoth(page, erPin(page));
  }
});

// What covers the map.
const COVERS =
  "#stay, #results, #map-close, #map-me, .maplibregl-ctrl-group, #map-credit, #chosen:not([hidden])";
const controls = (page: Page) => page.locator("#map-close, #map-me, .maplibregl-ctrl-group");
const dot = (page: Page) => map(page).locator(".you");
const word = (page: Page) => map(page).getByText("You", { exact: true });
const boxes = async (all: Locator) => Promise.all((await all.all()).map(box));
// Once the map has stopped, says what of the person and one pin is hidden.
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
// How far apart the person and a pin are on the screen, which tells how close the map is.
async function apart(page: Page, pin: Locator) {
  const [a, { x, y }] = [await box(dot(page)), await cornerOf(pin)];
  return Math.hypot((a.left + a.right) / 2 - x, (a.top + a.bottom) / 2 - y);
}
// The corner of a pin that points at its place, which is the one towards the person.
const cornerOf = (pin: Locator) =>
  pin.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const [, down, across] =
      /anchor-(top|bottom)-(left|right)/.exec([...element.classList].join(" ")) ?? [];
    return { x: across === "left" ? left : right, y: down === "top" ? top : bottom };
  });
const topOf = async (one: Locator) => (await box(one)).top;
// Many hospitals to the north and east of it, where the buttons are.
const CALOOCAN = { latitude: 14.6507, longitude: 120.9668 };
const QUEZON_CITY = { latitude: 14.6488, longitude: 121.0509 };
const NORTH_OF_EL_NIDO = { latitude: 11.1956, longitude: 119.4075 };

for (const height of [553, 629])
  test(`on 375 by ${height}, closing the card goes back to the chosen row`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height });
    await openMap(page);
    await settled(page);
    const row = rows(page).nth(14);
    await chooseRow(page, 14);
    await expectBoth(page, chosenPin(page));
    await page.getByRole("button", { name: "Close this hospital" }).click();
    await expect(row.getByRole("button")).toBeFocused();
    await expect(row.getByRole("heading")).toBeInViewport({ ratio: 1 });

    // The same when the whole map is closed.
    await settled(page);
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
  await chooseRow(page, 8);
  await expectBoth(page, chosenPin(page));
  const name = (await row.getByRole("heading").textContent()) ?? "";
  const distance = await apart(page, chosenPin(page));
  for (const leave of [
    async () => {
      // In the list beside the map, a tap on the name only chooses the hospital.
      await expect(row.getByRole("heading").getByRole("link")).toHaveCount(0);
      await chosen(page).getByRole("heading").getByRole("link").click();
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
    await expect(row.getByRole("heading")).toBeInViewport({ ratio: 1 });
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
  [390, 844],
  [740, 360],
  [768, 1024],
  [1280, 800],
  [1920, 1080],
] as const)
  test(`on ${width} by ${height}, every choice shows the person and the hospital`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await settled(page);
    for (const i of [0, 3, 14]) {
      await chooseRow(page, i);
      await expectBoth(page, chosenPin(page));
      await expectBoth(page, erPin(page));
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
    await chooseRow(page, 3);
    await expectBoth(page, chosenPin(page));
    expect(await apart(page, chosenPin(page))).toBeGreaterThan(30);
  });

// Only Chromium has this.
async function fingerOn(page: Page) {
  const touchscreen = await page.context().newCDPSession(page);
  const send = (
    type: "touchStart" | "touchMove" | "touchEnd",
    touchPoints: { x: number; y: number }[],
  ) => touchscreen.send("Input.dispatchTouchEvent", { type, touchPoints });
  return async ({ x, y }: { x: number; y: number }, by: { x: number; y: number }) => {
    await send("touchStart", [{ x, y }]);
    for (let i = 1; i <= 10; i += 1) {
      await send("touchMove", [{ x: x + (by.x * i) / 10, y: y + (by.y * i) / 10 }]);
      await page.waitForTimeout(16);
    }
    await send("touchEnd", []);
  };
}

test("a map that a finger dragged away comes back", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test drag with a finger");
  await page.setViewportSize({ width: 360, height: 740 });
  await openMap(page);
  await settled(page);
  const drag = await fingerOn(page);
  const flick = async () => {
    const { top, bottom } = await box(page.locator("#map-free"));
    await drag({ x: 40, y: (top + bottom) / 2 }, { x: 280, y: 0 });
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

  await chooseRow(page, 3);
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

for (const [width, height] of [
  [360, 640],
  [390, 844],
  [740, 360],
  [1280, 800],
] as const)
  test(`on ${width} by ${height}, no pin stands on the person`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const isDotSeen = async () => {
      const { left, right, top, bottom } = await box(dot(page));
      const [x, y] = [(left + right) / 2, (top + bottom) / 2];
      const middle = { left: x, right: x, top: y, bottom: y };
      expect((await boxes(pins(page))).filter((pin) => touch(pin, middle))).toEqual([]);
    };
    // Hospitals on all sides, and an ER close by.
    for (const at of [QUEZON_CITY, PASIG, EL_NIDO]) {
      await openMap(page, at);
      await settled(page);
      await isDotSeen();
      await chooseRow(page, (await rows(page).count()) - 1);
      await expectBoth(page, chosenPin(page));
      await isDotSeen();
      await page.getByRole("button", { name: "Close this hospital" }).click();
      await expectBoth(page, erPin(page));
      await isDotSeen();
    }
  });

for (const [width, height] of [
  [360, 640],
  [360, 740],
  [375, 667],
] as const)
  test(`on ${width} by ${height}, the chosen row shows under a tall card`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.route("**/api/nearby", async (route) => {
      const response = await route.fetch();
      const answer = (await response.json()) as { places: object[] };
      const places = answer.places.map((place) => ({
        ...place,
        name: "Metro North Medical Center and Hospital",
        town: "Quezon City",
        phone: { show: "(02) 8426 8000", dial: "+63284268000" },
        checked: "2026-12-22",
      }));
      await route.fulfill({ response, json: { ...answer, places } });
    });
    await openMap(page);
    for (const i of [4, 11]) {
      await chooseRow(page, i);
      await expectBoth(page, chosenPin(page));
      await expect(rows(page).nth(i)).toBeInViewport({ ratio: 0.98 });
    }
  });

test("the bar does not count a list of one", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route("**/api/nearby", async (route) => {
    const response = await route.fetch();
    const answer = (await response.json()) as { places: object[] };
    await route.fulfill({ response, json: { ...answer, places: answer.places.slice(0, 1) } });
  });
  await openMap(page);
  await settled(page);
  await page.getByRole("button", { name: "Show more" }).click();
  await isUp(page);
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
    const others = await boxes(page.locator("#map-credit, #chosen"));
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
      const frame = await box(page.locator("#map-free"));
      const inView = (await boxes(pins(page))).filter((pin) => touch(pin, frame));
      expect(inView.length).toBeGreaterThan(0);
      for (const button of await boxes(controls(page)))
        expect(inView.filter((pin) => touch(pin, button))).toEqual([]);
    }
  });

test("the first view comes back when the screen changes or a card closes, unless the person moved it", async ({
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
  const middle = async () => {
    const [frame, you] = [await box(page.locator("#map-box")), await box(dot(page))];
    return you.left - (frame.left + frame.right) / 2;
  };
  const drag = async () => {
    const { left, bottom } = await box(page.locator("#map-free"));
    await page.mouse.move(left + 60, bottom - 60);
    await page.mouse.down();
    await page.mouse.move(left + 200, bottom - 60, { steps: 5 });
    await page.mouse.up();
    // It slides on for a while.
    let before = NaN;
    await expect(async () => {
      const last = before;
      before = await middle();
      expect(before).toBe(last);
    }).toPass({ intervals: [200], timeout: 5000 });
    return before;
  };
  const moved = await drag();
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.waitForTimeout(300);
  expect(Math.abs((await middle()) - moved)).toBeLessThan(2);

  await chooseRow(page, 0);
  await expectBoth(page, chosenPin(page));
  const movedAgain = await drag();
  await page.getByRole("button", { name: "Close this hospital" }).click();
  await page.waitForTimeout(700);
  expect(Math.abs((await middle()) - movedAgain)).toBeLessThan(2);
});

test("the wheel cannot take the map so far away that all pins are one", async ({ page }) => {
  await openMap(page, NORTH_OF_EL_NIDO);
  await settled(page);
  const { left, right, top, bottom } = await box(page.locator("#map-free"));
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
  // What the card made room for is in other places again, so the map makes way for that.
  await expect(chosen(page)).toBeHidden();
  await expectBoth(page, erPin(page));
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
  await chooseRow(page, 1);
  await expect(directions).not.toHaveCSS("background-color", red);
});

test("the second tap of a double tap on a pin finds nothing on the card that just came", async ({
  page,
}) => {
  await openMap(page);
  await settled(page);
  // What a tap would land on right now, of all that lies on the map.
  const taken = (from: Element, isTapped: boolean) => {
    if (isTapped) from.dispatchEvent(new MouseEvent("click"));
    const all = document.querySelectorAll("#chosen a, #chosen button, #map-tools button");
    return [...all].flatMap((one) => {
      const { x, y, width, height } = one.getBoundingClientRect();
      const top = document.elementFromPoint(x + width / 2, y + height / 2);
      return width && one.contains(top) ? [one.ariaLabel ?? one.textContent.trim()] : [];
    });
  };
  // Both at once, because a slow test would come too late.
  expect(await erPin(page).evaluate(taken, true)).toEqual([]);
  await expect(chosen(page)).toBeVisible();
  await settled(page);
  expect(await chosen(page).evaluate(taken, false)).toContain(PASIG_ER);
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
      if (isOpen) await pullUp(page);
      await rows(page)
        .last()
        .evaluate((one) => {
          one.scrollIntoView({ block: "end" });
        });
      await expect(rows(page).last()).toBeInViewport({ ratio: 0.9 });
      if (!stays && !isOpen) await expect(risk(page)).not.toBeInViewport();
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
        if (left < 24 && stays) expect(bottom).toBeLessThan(height / 2);
      }
      await page.evaluate(() => {
        scrollTo(0, 0);
      });
      await expectSound(page);
    }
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

// How far down the first hospital was before the tarsier came to these lists.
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
    await expect(tarsier(page)).toBeVisible({ visible: width < 768 });
  });

for (const [width, height] of [
  [360, 480],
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

test("a low and wide phone shows both above a tall card", async ({ page }) => {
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
    const { left, right } = await box(risk(page));
    for (const way of await boxes(risk(page).getByRole("link"))) {
      expect(way.left).toBeGreaterThan(left);
      expect(way.right).toBeLessThan(right);
    }
    await erPin(page).click();
    for (const name of [/^Directions to /, /^Call /])
      await expect(chosen(page).getByRole("link", { name })).toBeInViewport({ ratio: 1 });
  });

for (const [width, height] of [
  [320, 640],
  [360, 480],
] as const)
  test(`on ${width} by ${height}, the card of the ER alone takes the place of its row`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await allowLocation(page, PASIG);
    await page.goto("/");
    await page.getByRole("button", { name: "Nearest ER now" }).click();
    await show(page).click();
    await isDrawn(page);
    await settled(page);
    await erPin(page).click();
    await expectBoth(page, chosenPin(page));
    for (const name of [/^Directions to /, /^Call /])
      await expect(chosen(page).getByRole("link", { name })).toBeInViewport({ ratio: 1 });
    await expect(rows(page)).toBeHidden();
    await page.getByRole("button", { name: "Close this hospital" }).click();
    await expect(rows(page).getByRole("heading")).toBeInViewport({ ratio: 1 });
    await expectBoth(page, erPin(page));
  });

test("the credit is never cut off, also with the browser's own text at twice the size", async ({
  page,
}) => {
  for (const [width, height] of [
    // The same as 360 by 740 with such text.
    [180, 370],
    [320, 640],
    [360, 740],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const at of [PASIG, NORTH_OF_EL_NIDO]) {
      await openMap(page, at);
      await settled(page);
      await expect(credit(page)).toBeInViewport({ ratio: 1 });
      // It stays along the lower edge, and all the rest ends above it.
      const { top, bottom } = await box(credit(page));
      expect(bottom).toBeCloseTo(height, 0);
      expect((await box(drawer(page))).bottom).toBeLessThanOrEqual(top);
      const covered = [];
      for (const link of await credit(page).getByRole("link").all())
        if (!(await isWhole(link))) covered.push(await link.textContent());
      expect(covered).toEqual([]);
    }
  }
});

const lastRow = (page: Page) => rows(page).last().getByRole("heading");
// Nothing lies on any of its sides.
const isWhole = (one: Locator) =>
  one.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const [x, y] = [(left + right) / 2, (top + bottom) / 2];
    return [
      [left + 2, y],
      [right - 2, y],
      [x, top + 2],
      [x, bottom - 2],
    ].every(([a = 0, b = 0]) => element.contains(document.elementFromPoint(a, b)));
  });
// How many pixels of a row are above or below what shows of the list. A browser scrolls by whole pixels, so
// a part of one can be. A ratio does not tell, because in WebKit it also leaves out what the list has over a
// whole pixel.
const cutOff = (row: Locator) =>
  row.evaluate((one) => {
    const list = document.querySelector("#inside")?.getBoundingClientRect() ?? new DOMRect();
    const title = document.querySelector("#results-top")?.getBoundingClientRect() ?? list;
    const { top, bottom } = one.getBoundingClientRect();
    return Math.max(list.top - top, title.bottom - top, bottom - list.bottom);
  });
const isUp = async (page: Page) => {
  await expect(bar(page)).toHaveText("Show less");
  await expect(bar(page)).toHaveAttribute("aria-expanded", "true");
  await isStill(drawer(page));
  const gap = (await topOf(drawer(page))) - (await box(page.locator("#stay"))).bottom;
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThan(24);
};
const isShort = async (page: Page) => {
  await expect(bar(page)).toHaveText(/^Show all \d+$/);
  await expect(bar(page)).toHaveAttribute("aria-expanded", "false");
  await isStill(drawer(page));
  const { top, bottom } = await box(page.locator("#map-free"));
  expect(bottom - top).toBeGreaterThan(88);
  expect(bottom).toBeLessThan(await topOf(drawer(page)));
};
async function dragBar(page: Page, by: number, isSlow = true) {
  await settled(page);
  const { left, right, top, bottom } = await box(bar(page));
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 5; i += 1) {
    await page.mouse.move(x, y + (by * i) / 5);
    if (isSlow) await page.waitForTimeout(40);
  }
  return { drop: () => page.mouse.up(), y };
}
const isPageStill = async (page: Page) => {
  const scrolled = await page.evaluate(() => {
    scrollBy(0, 100);
    return scrollY;
  });
  expect(scrolled).toBe(0);
};

for (const [width, height] of [
  [360, 740],
  [390, 844],
] as const)
  test(`on ${width} by ${height}, the list is a drawer over the map`, async ({
    page,
    hasTouch,
  }) => {
    test.skip(!hasTouch, "It is tapped here. The next test drags it with a mouse too");
    await page.setViewportSize({ width, height });
    await openMap(page);
    await settled(page);
    expect(await box(page.locator("#map-box"))).toEqual({
      left: 0,
      right: width,
      top: 0,
      bottom: await topOf(credit(page)),
    });
    await isShort(page);
    await expect(near(page, "you")).toBeInViewport({ ratio: 1 });
    await expect(rows(page).nth(1)).toBeInViewport({ ratio: 1 });
    await expectSound(page);

    // Up by a tap, to the last row and the small print, and down by the bar.
    await bar(page).tap();
    await isUp(page);
    await expect(risk(page)).toBeInViewport({ ratio: 1 });
    const print = page.getByText("Some hospitals are still missing from our list.");
    await print.scrollIntoViewIfNeeded();
    // The list can end at a part of a pixel.
    await expect(print).toBeInViewport({ ratio: 0.99 });
    await expect(lastRow(page)).toBeInViewport({ ratio: 1 });
    await isUp(page);
    await isPageStill(page);
    await expectSound(page);
    await bar(page).tap();
    await isShort(page);

    // Up by a drag, and down by one. At the end of the list, the short drawer is higher.
    const up = await dragBar(page, -height / 6);
    expect(Math.abs((await box(bar(page))).top + 25 - (up.y - height / 6))).toBeLessThan(8);
    await up.drop();
    await isUp(page);
    await (await dragBar(page, height / 4)).drop();
    await isShort(page);

    // A tap on the map beside it, so close to a row that a phone could take it for one, or above it.
    const { bottom } = await box(page.locator("#stay"));
    for (const [x, y] of [
      [5, height / 2],
      [width - 5, height / 2],
      [width / 2, bottom + 6],
    ] as const) {
      await bar(page).tap();
      await isUp(page);
      await page.touchscreen.tap(x, y);
      await isShort(page);
      await expect(chosen(page)).toBeHidden();
    }

    // A tap on a hospital.
    await bar(page).tap();
    await isUp(page);
    await rows(page).nth(4).getByRole("button").tap();
    await isShort(page);
    await expect(chosen(page).getByRole("heading")).toBeFocused();
    expect(await marked(page)).toEqual(["5", "5"]);
    await expectBoth(page, chosenPin(page));
    expect((await box(chosen(page))).bottom).toBeLessThan(await topOf(drawer(page)));
    // Right under the bar, because the title gives way to the row.
    const isAtTop = async (i: number) => {
      const { bottom } = await box(bar(page));
      expect(Math.abs((await topOf(rows(page).nth(i))) - bottom)).toBeLessThan(3);
    };
    await isAtTop(4);
    await expectSound(page);

    // Then another one, further down and further up.
    for (const i of [9, 1]) {
      await settled(page);
      await bar(page).tap();
      await isUp(page);
      await rows(page).nth(i).getByRole("button").tap();
      await isShort(page);
      await expect(chosen(page).locator(".num")).toHaveText(String(i + 1));
      await isAtTop(i);
    }

    // Up with a card open, and down again.
    await bar(page).tap();
    await isUp(page);
    await bar(page).tap();
    await expect(chosen(page)).toBeVisible();
    await settled(page);
    await page.getByRole("button", { name: "Close this hospital" }).tap();
    await isShort(page);
    await expect(chosen(page)).toBeHidden();
    expect(await marked(page)).toEqual([]);

    // The page goes on where the drawer was.
    await bar(page).tap();
    await isUp(page);
    await rows(page)
      .nth(12)
      .evaluate((one) => {
        one.scrollIntoView();
      });
    await bar(page).tap();
    await isShort(page);
    await expect(rows(page).nth(12)).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Close map" }).tap();
    await expect(rows(page).nth(12).getByRole("heading")).toBeFocused();
    await expect(rows(page).nth(12).getByRole("heading")).toBeInViewport({ ratio: 1 });
    await expect(page.locator("footer")).toBeVisible();
  });

test("the drawer follows the pointer, and knows a flick and a drag that is cancelled", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openMap(page);
  // A short and fast one is enough.
  await (await dragBar(page, -60, false)).drop();
  await isUp(page);
  await (await dragBar(page, 60, false)).drop();
  await isShort(page);

  // Less than a finger moves during a tap.
  await (await dragBar(page, -3)).drop();
  await isUp(page);
  await (await dragBar(page, 200)).drop();
  await isShort(page);

  // The last move counts, also when the drawer is still higher than it was.
  const { drop, y } = await dragBar(page, -250);
  await page.mouse.move(180, y - 200, { steps: 4 });
  await drop();
  await isShort(page);

  // The keyboard works right after a drag.
  await (await dragBar(page, -200)).drop();
  await isUp(page);
  await bar(page).press("Enter");
  await isShort(page);

  // The browser took the pointer away, as for a call that comes in.
  await dragBar(page, -200);
  await bar(page).dispatchEvent("pointercancel");
  await isShort(page);
});

test("a finger drags the drawer by its bar, and the list only scrolls", async ({
  page,
  browserName,
  hasTouch,
}) => {
  test.skip(
    browserName !== "chromium" || !hasTouch,
    "Only Chromium lets a test drag with a finger",
  );
  await openMap(page);
  await settled(page);
  const finger = await fingerOn(page);
  const drag = async (one: Locator, by: number) => {
    const { left, right, top, bottom } = await box(one);
    await finger({ x: (left + right) / 2, y: (top + bottom) / 2 }, { x: 0, y: by });
  };
  await drag(bar(page), -200);
  await isUp(page);
  const before = await box(drawer(page));
  await drag(drawer(page), -200);
  await expect(rows(page).first()).not.toBeInViewport();
  // Past its start, nothing else goes on.
  for (let i = 0; i < 4; i += 1) {
    await page.waitForTimeout(500);
    await drag(drawer(page), 200);
  }
  await expect(rows(page).first()).toBeInViewport({ ratio: 1 });
  expect(await box(drawer(page))).toEqual(before);
  await isPageStill(page);
  await expect(chosen(page)).toBeHidden();
  await drag(bar(page), 300);
  await isShort(page);
});

test("the drawer works by keyboard, and nothing that is covered gets the focus", async ({
  page,
  browserName,
}) => {
  // Safari goes past links without Option.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await page.setViewportSize({ width: 360, height: 740 });
  await openMap(page);
  await expect(map(page)).toBeFocused();
  await bar(page).focus();
  await page.keyboard.press("Enter");
  await isUp(page);
  await expect(bar(page)).toBeFocused();
  // Back from the bar is the nearest ER, because all of the map is behind the drawer.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab");
  await expect(risk(page).getByRole("link", { name: /^Directions/ })).toBeFocused();
  await bar(page).focus();
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press(tab);
    await expect(rows(page).nth(i).getByRole("button")).toBeFocused();
    await expect.poll(() => cutOff(rows(page).nth(i))).toBeLessThan(1);
  }
  await page.keyboard.press("Enter");
  await expect(chosen(page).getByRole("heading")).toBeFocused();
  await isShort(page);
  await expect(rows(page).nth(11)).toBeInViewport({ ratio: 0.9 });
  await page.getByRole("button", { name: "Close this hospital" }).press("Enter");
  await expect(rows(page).nth(11).getByRole("button")).toBeFocused();
  await expect(rows(page).nth(11)).toBeInViewport({ ratio: 0.9 });

  // Where only the bar has room, a row that gets the focus pulls the list up.
  await page.setViewportSize({ width: 375, height: 520 });
  await rows(page).nth(11).getByRole("button").press("Enter");
  await expect(chosen(page).getByRole("heading")).toBeFocused();
  await isStill(drawer(page));
  await bar(page).focus();
  await page.keyboard.press(tab);
  await isUp(page);
  await expect(page.locator("#places :focus")).toBeInViewport({ ratio: 1 });
});

test("the drawer slides, but not for someone who asked for less movement", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openMap(page);
  await settled(page);
  const steps = () =>
    page.evaluate(async () => {
      const list = document.querySelector("#results");
      const seen = new Set<number>();
      document.querySelector<HTMLElement>("#pull")?.click();
      for (let i = 0; i < 15; i += 1) {
        await new Promise((done) => requestAnimationFrame(done));
        seen.add(Math.round(list?.getBoundingClientRect().top ?? 0));
      }
      return seen.size;
    });
  expect(await steps()).toBeGreaterThan(3);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await isStill(drawer(page));
  expect(await steps()).toBe(1);
});

test("the tarsier sits on the short drawer, and leaves when it is up or a card is open", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openMap(page, NORTH_OF_EL_NIDO);
  await settled(page);
  await expect(tarsier(page)).toBeInViewport({ ratio: 0.9 });
  const sits = await box(tarsier(page));
  expect(Math.abs(sits.bottom - (await topOf(drawer(page))))).toBeLessThan(4);
  for (const other of await boxes(page.locator("#stay, #map-credit, #map-tools > *")))
    expect(touch(sits, other)).toBe(false);
  await expect(page.getByRole("heading", { name: /^No Maxicare/ })).toBeInViewport({ ratio: 1 });
  await expectSound(page);
  await bar(page).click();
  await isUp(page);
  await expect(tarsier(page)).toBeHidden();
  await expect(page.getByText("An infirmary is closer:")).toBeInViewport({ ratio: 1 });
  await expectSound(page);
  await rows(page).nth(1).getByRole("button").click();
  await expect(tarsier(page)).toBeHidden();
  await expectBoth(page, chosenPin(page));
  await expectSound(page);
  await page.getByRole("button", { name: "Close this hospital" }).click();
  await expect(tarsier(page)).toBeVisible();
  // The box is back where it was once the map is closed.
  await page.getByRole("button", { name: "Close map" }).click();
  expect((await box(page.locator("#closer"))).bottom).toBeLessThan(await topOf(drawer(page)));
});

for (const [width, height] of [
  [740, 360],
  [768, 1024],
  [1280, 800],
  [1920, 1080],
] as const)
  test(`on ${width} by ${height}, the list is a column on a map that fills the window`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await settled(page);
    expect(await box(page.locator("#map-box"))).toEqual({
      left: 0,
      right: width,
      top: 0,
      bottom: await topOf(credit(page)),
    });
    await expect(bar(page)).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeHidden();
    await expect(page.locator("footer")).toBeHidden();
    const list = await box(drawer(page));
    expect(list.top).toBeGreaterThan((await box(page.locator("#stay"))).bottom);
    expect((await topOf(credit(page))) - list.bottom).toBeLessThan(24);
    expect(list.right).toBeLessThanOrEqual(width / 2);
    // The map can be dragged in the gap beside the column too.
    expect(
      await page.evaluate(
        ([x = 0, y = 0]) => document.elementFromPoint(x, y)?.closest("#map-box") !== null,
        [list.right + 4, list.bottom - 5],
      ),
    ).toBe(true);
    await page.mouse.move(list.left + 50, list.bottom - 50);
    await page.mouse.wheel(0, 5000);
    // On a low screen, the small print after the last row is all there is room for.
    await expect(page.getByText("so call before you go.")).toBeInViewport({ ratio: 0.8 });
    await expect(risk(page)).toBeInViewport({ ratio: 1 });
    await isPageStill(page);
    await expectSound(page);

    await rows(page).last().getByRole("button").click();
    await expectBoth(page, chosenPin(page));
    const card = await box(chosen(page));
    expect(card.left).toBeGreaterThan(list.right);
    await expect(chosen(page)).toBeInViewport({ ratio: 1 });
    await expectSound(page);
    await page.getByRole("button", { name: "Close this hospital" }).click();
    await settled(page);
    await map(page).getByRole("button", { name: "Show me on the map" }).click();
    await expectBoth(page, erPin(page));
    await erPin(page).click();
    await expectBoth(page, chosenPin(page));
    await expect(chosen(page).getByText("Nearest ER")).toBeVisible();
  });

test("without a map, all of the list shows, and the map can still be closed", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await context.route(`${TILES}/**`, (route) => route.abort());
  await show(page).click();
  await expect(page.getByText(FAILED)).toBeInViewport({ ratio: 1 });
  await settled(page);
  await expect(bar(page)).toBeHidden();
  const { top, bottom } = await box(drawer(page));
  expect(bottom - top).toBeGreaterThan(740 / 2);
  await rows(page)
    .last()
    .getByRole("link", { name: /^Directions/ })
    .click({ trial: true });
  await isPageStill(page);
  await page.getByRole("button", { name: "Close map" }).click();
  await expect(map(page)).toBeHidden();
});

test("without a map, the browser's own text at twice the size leaves room for the list", async ({
  page,
  context,
}) => {
  // The same as 360 by 740 with such text.
  await page.setViewportSize({ width: 180, height: 370 });
  await comeBack(page);
  await context.route(`${TILES}/**`, (route) => route.abort());
  await show(page).click();
  await expect(page.getByText(FAILED)).toBeInViewport();
  await settled(page);
  await again(page).click({ trial: true });
  const row = rows(page).nth(3);
  for (const one of [
    row.getByRole("heading"),
    row.getByRole("link", { name: /^Directions/ }),
    rows(page)
      .last()
      .getByRole("link", { name: /^Suggest an update/ }),
  ]) {
    await one.focus();
    await one.evaluate((element) => {
      element.scrollIntoView({ block: "nearest" });
    });
    await expect.poll(() => isWhole(one)).toBe(true);
    await expect(risk(page)).toBeInViewport({ ratio: 1 });
  }
  await isPageStill(page);
  await expectSound(page);
  // Not by the button, which would first be scrolled to.
  await page.goBack();
  await expect(rows(page).last().getByRole("heading")).toBeFocused();
});

test("the message on the map leaves nothing behind once the map is there", async ({ page }) => {
  await openMap(page);
  const says = page.locator(".map-says");
  const { left, right, top, bottom } = await box(says);
  expect((right - left) * (bottom - top)).toBe(0);
  await expect(says).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});
