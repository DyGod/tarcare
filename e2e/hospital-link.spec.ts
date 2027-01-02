import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import {
  allowLocation,
  countLocating,
  expectNothingCutOff,
  expectSound,
  filesOnPhone,
  PASIG,
  refuseLocation,
  useOwnNetwork,
  watchAddresses,
} from "./page.ts";

test.beforeEach(useOwnNetwork);

// These depend on data/places.json and data/place-edits.json.
const HOSPITAL = "/hospitals/659/";
const FAR = "7.5\u00a0km in a straight line";
const NO_PHONE = "/hospitals/41/";
const NO_POINT = "/hospitals/2/";
const INFIRMARY = "/hospitals/337/";
// Its position is checked, but tools/pictures/made-up.ts leaves its picture out.
const NO_PICTURE = "/hospitals/1/";

const readData = (name: string): unknown => JSON.parse(readFileSync(`data/${name}.json`, "utf8"));
interface Listed {
  number: number;
  name: string;
  phone: string | null;
  position: string;
}
const pins = new Map(
  (readData("place-edits") as { number: number; pin?: { position: string } }[]).map(
    ({ number, pin }) => [number, pin],
  ),
);
const places = (readData("places") as Listed[]).map((place) => ({
  ...place,
  position: pins.get(place.number)?.position ?? place.position,
}));
const longest = (of: typeof places) =>
  of.reduce((a, b) => (b.name.length > a.name.length ? b : a)).number;

const link = (page: Page, name: string | RegExp) =>
  page.getByRole("main").getByRole("link", { name });
const picture = (page: Page) => page.getByRole("main").getByRole("img", { name: /^Map/ });
const share = (page: Page) => page.getByRole("button", { name: "Share" });
const away = (page: Page) => page.locator("[data-away]");
const said = (page: Page) => page.getByRole("main").getByRole("status");

type Shared = Window & { shared: ShareData[]; copied: string[] };
const sharedIn = (page: Page) => page.evaluate(() => (window as unknown as Shared).shared);
const copiedIn = (page: Page) => page.evaluate(() => (window as unknown as Shared).copied);

// Its share menu "opens", or there is "none", or it fails with an error of this name.
const usePhone = (page: Page, menu: string, canCopy = true) =>
  page.addInitScript(
    ([menu, canCopy]) => {
      const seen = window as unknown as Shared;
      seen.shared = [];
      seen.copied = [];
      if (menu === "none") Reflect.deleteProperty(Navigator.prototype, "share");
      else
        Navigator.prototype.share = (data = {}) => {
          seen.shared.push(data);
          return menu === "opens" ? Promise.resolve() : Promise.reject(new DOMException("", menu));
        };
      navigator.clipboard.writeText = (text) => {
        if (!canCopy) return Promise.reject(new DOMException("", "NotAllowedError"));
        seen.copied.push(text);
        return Promise.resolve();
      };
    },
    [menu, canCopy] as const,
  );

test("on a phone the name, the map, the facts, Call and Directions are in view at once", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(HOSPITAL);
  for (const part of [
    page.getByRole("heading", { level: 1 }),
    picture(page),
    page.locator(".facts"),
    link(page, "Call"),
    link(page, "Directions"),
  ])
    await expect(part).toBeInViewport({ ratio: 1 });
});

test("directions and Call are in view without scrolling, also under the longest name", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const unchecked = longest(places.filter(({ phone, position }) => phone && position === "check"));
  const pictured = longest(places.filter(({ phone, position }) => phone && position === "sure"));
  for (const place of [longest(places), unchecked, pictured, 659]) {
    await page.goto(`/hospitals/${place}/`);
    await expect(link(page, "Call")).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".ways .solid")).toHaveText(
      /^\s*(Directions|Search Google Maps)\s*$/,
    );
    await expect(page.locator(".ways .solid")).toBeInViewport({ ratio: 1 });
  }
  await page.goto(`/hospitals/${unchecked}/`);
  await expect(link(page, "Directions")).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("Nobody has checked its place on the map.")).toBeVisible();
});

test("a place without a phone number, or without a position, still helps", async ({ page }) => {
  await page.goto(NO_PHONE);
  await expect(link(page, "Directions")).toBeVisible();
  await expect(link(page, "Call")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "We have no phone number" })).toBeDisabled();
  await expect(share(page)).toBeVisible();
  await page.goto(NO_POINT);
  await expect(link(page, "Search Google Maps")).toBeVisible();
  await expect(link(page, "Directions")).toHaveCount(0);
  await expect(away(page)).toHaveCount(0);
  await expect(share(page)).toBeVisible();
});

test("the picture of the map leads to directions, and has its credits under it", async ({
  page,
}) => {
  await page.goto(HOSPITAL);
  const way = link(
    page,
    "Map with a pin at World Citi Medical Center, one at another hospital, and a dot as an example of where you could be. Shows the way in Google Maps.",
  );
  const directions = await link(page, "Directions").getAttribute("href");
  await expect(way).toHaveAttribute("href", directions ?? "");
  await expect(picture(page)).toHaveJSProperty("naturalWidth", 1000);
  const credit = page.locator(".picture p");
  await expect(credit).toHaveText("© OpenStreetMap © OpenMapTiles");
  await expect(credit.getByRole("link", { name: "OpenStreetMap" })).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
  const file = (await picture(page).getAttribute("src")) ?? "";
  const { status, headers } = await page.evaluate(async (file) => {
    const response = await fetch(file);
    return { status: response.status, headers: Object.fromEntries(response.headers) };
  }, file);
  expect(status).toBe(200);
  expect(headers).toMatchObject({
    "content-type": "image/webp",
    "cache-control": "public, max-age=31536000, immutable",
  });
});

test("a page never cuts off the top or bottom of its picture", async ({ page }) => {
  for (const [width, height] of [
    [360, 560],
    [375, 553],
    [390, 844],
    [667, 331],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(HOSPITAL);
    const box = await picture(page).boundingBox();
    // That of the whole picture. In a wider room, it would be larger than the room is high.
    expect((box?.width ?? 0) / (box?.height ?? 1), `${width} by ${height}`).toBeLessThan(3.34);
  }
});

test("a slow picture has its room from the start, and one that fails keeps it", async ({
  page,
}) => {
  let send = () => {};
  const asked = new Promise<void>((done) => (send = done));
  await page.route("**/pictures/*", async (route) => {
    await asked;
    await route.continue();
  });
  await page.goto(HOSPITAL, { waitUntil: "domcontentloaded" });
  // In WebKit, document.fonts.ready waits for the picture too.
  await page.evaluate(() => document.fonts.load("500 1rem 'Hanken Grotesk'"));
  const spots = () =>
    page
      .locator("main .card > *, .facts li, .picture *, footer")
      .evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
  await expect(share(page)).toBeVisible();
  const before = await spots();
  await expect(picture(page)).toHaveJSProperty("complete", false);
  send();
  await expect(picture(page)).toHaveJSProperty("naturalWidth", 1000);
  expect(await spots()).toEqual(before);
  await page.unroute("**/pictures/*");
  await page.route("**/pictures/*", (route) => route.abort());
  await page.reload();
  await expect(picture(page)).toHaveJSProperty("complete", true);
  await expect(picture(page)).toHaveJSProperty("naturalWidth", 0);
  await expect(share(page)).toBeVisible();
  // Safari makes the picture itself smaller, and what is around it must stay.
  await expect.poll(async () => (await spots()).at(-1)).toBe(before.at(-1));
  await expect(link(page, "Directions")).toBeVisible();
  await expectSound(page);
});

test("a place without a picture, or that nobody has checked, has a page without one", async ({
  page,
}) => {
  const unchecked = places.find(({ position }) => position === "check")?.number ?? 0;
  for (const address of [NO_PICTURE, `/hospitals/${unchecked}/`, NO_POINT]) {
    await page.goto(address);
    await expect(link(page, "Do you know which HMOs it takes? Tell us")).toBeVisible();
    await expect(page.locator("main img, .picture")).toHaveCount(0);
    await expectSound(page);
  }
});

test("an infirmary says that it may not have an ER, and leads to the nearest one", async ({
  page,
}) => {
  await page.goto(INFIRMARY);
  await expect(page.getByText("Inf", { exact: true })).toBeVisible();
  await expect(page.getByTitle("Infirmary", { exact: true })).toContainText("Infirmary");
  await expect(page.getByText("An infirmary may not have an ER.")).toBeVisible();
  await link(page, "nearest ER").click();
  await expect(page).toHaveURL("/er/");
});

test("Share gives the menu the short link, and nothing about the person", async ({
  page,
  baseURL,
}) => {
  await usePhone(page, "opens");
  await allowLocation(page, PASIG);
  await page.addInitScript(() => {
    localStorage.setItem("hmo", "maxicare");
  });
  await page.goto(`${HOSPITAL}#hmo=icare&near=pasig`);
  await expect(away(page)).toHaveText(FAR);
  await share(page).click();
  expect(await sharedIn(page)).toEqual([
    { title: "World Citi Medical Center", url: `${baseURL}/h/659` },
  ]);
  expect(await copiedIn(page)).toEqual([]);
  await expect(said(page)).toBeEmpty();
  await page.goto("/h/659");
  await expect(page).toHaveURL(HOSPITAL);
});

test("someone who closes the share menu, or taps twice, gets no error", async ({ page }) => {
  for (const why of ["AbortError", "InvalidStateError"]) {
    await usePhone(page, why);
    await page.goto(HOSPITAL);
    await share(page).click();
    expect(await sharedIn(page)).toHaveLength(1);
    await expect(said(page)).toBeEmpty();
    expect(await copiedIn(page)).toEqual([]);
  }
});

test("without a share menu, or when it fails, the link is copied and the page says so", async ({
  page,
  baseURL,
}) => {
  for (const menu of ["none", "NotAllowedError"]) {
    await usePhone(page, menu);
    await page.goto(HOSPITAL);
    await share(page).press("Enter");
    await expect(said(page)).toHaveText("Link copied. Paste it in a message.");
    expect(await copiedIn(page)).toEqual([`${baseURL}/h/659`]);
  }
  await expectSound(page);
});

test("when nothing can be copied either, the link is there to copy by hand", async ({
  page,
  baseURL,
}) => {
  await usePhone(page, "none", false);
  await page.goto(HOSPITAL);
  await share(page).click();
  await expect(said(page)).toHaveText(`Copy this link to send it: ${baseURL}/h/659`);
  await expect(link(page, `${baseURL}/h/659`)).toHaveAttribute("href", `${baseURL}/h/659`);
  await page.setViewportSize({ width: 320, height: 640 });
  await expectSound(page);
});

test("someone who allows their location sees how far it is, and nothing moves or is sent", async ({
  page,
}) => {
  await allowLocation(page, PASIG);
  const addresses = watchAddresses(page);
  const bodies: (string | null)[] = [];
  page.on("request", (request) => bodies.push(request.postData()));
  let find = () => {};
  const found = new Promise<void>((done) => (find = done));
  await page.exposeFunction("found", () => found);
  await page.addInitScript(() => {
    const { geolocation } = navigator;
    const real = geolocation.getCurrentPosition.bind(geolocation);
    geolocation.getCurrentPosition = (...all) => {
      void (window as unknown as { found: () => Promise<void> }).found().then(() => {
        real(...all);
      });
    };
  });
  await page.goto(HOSPITAL);
  const parts = page.locator("main .card > *, .facts li, .ways > *, footer");
  const spots = () =>
    parts.evaluateAll((all) =>
      all.map((one) => JSON.stringify((one as HTMLElement).getBoundingClientRect())),
    );
  await expect(share(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const before = await spots();
  await expect(away(page)).toBeEmpty();
  find();
  await expect(away(page)).toHaveText(FAR);
  expect(await spots()).toEqual(before);
  expect(bodies.filter(Boolean)).toEqual([]);
  // Its own position is in the link for directions, but never that of the person.
  expect((await addresses()).join(" ")).not.toMatch(/14\.56|121\.07/);
});

test("the page never asks for a location, and shows no distance without one", async ({ page }) => {
  const count = await countLocating(page);
  await page.goto(HOSPITAL);
  await expect(share(page)).toBeVisible();
  await page.evaluate(() => navigator.permissions.query({ name: "geolocation" }));
  await expect(away(page)).toBeEmpty();
  expect(count()).toBe(0);
});

test("a browser that cannot tell what is allowed is not asked either", async ({ page }) => {
  const count = await countLocating(page);
  await page.addInitScript(() => {
    navigator.permissions.query = () => Promise.reject(new TypeError());
  });
  await page.goto(HOSPITAL);
  await expect(share(page)).toBeVisible();
  await expect(away(page)).toBeEmpty();
  expect(count()).toBe(0);
});

test("a phone that cannot tell where it is changes nothing", async ({ page }) => {
  const faults: string[] = [];
  page.on("pageerror", ({ message }) => faults.push(message));
  await allowLocation(page, PASIG);
  await refuseLocation(page, 2);
  await page.goto(HOSPITAL);
  await expect(share(page)).toBeVisible();
  await expect(away(page)).toBeEmpty();
  expect(faults).toEqual([]);
});

test("the page is sound with all of it showing, also with large text", async ({ page }) => {
  await usePhone(page, "none");
  await allowLocation(page, PASIG);
  for (const size of ["100%", "200%"]) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(HOSPITAL);
    await page.evaluate((text) => {
      document.documentElement.style.fontSize = text;
    }, size);
    await share(page).click();
    await expect(away(page)).toHaveText(FAR);
    await expect(said(page)).toHaveText(/^Link copied/);
    await expectSound(page);
    await expectNothingCutOff(page);
  }
});

test("a visit to a hospital's page keeps nothing on the phone", async ({ page }) => {
  await page.goto(HOSPITAL);
  await expect(share(page)).toBeVisible();
  expect(await filesOnPhone(page)).toEqual([]);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("everything is there but Share and the distance", async ({ page }) => {
    await page.goto(HOSPITAL);
    await expect(link(page, "Directions")).toBeVisible();
    await expect(link(page, "Call")).toBeVisible();
    await expect(link(page, "nearest ER")).toHaveAttribute("href", "/er/");
    await expect(page.locator(".hmos li").first()).toBeVisible();
    await expect(picture(page)).toHaveJSProperty("naturalWidth", 1000);
    await expect(share(page)).toBeHidden();
    // Neither leaves a hole.
    await expect(page.locator("[data-share]")).toHaveCSS("display", "none");
    await expect(away(page)).toHaveCSS("display", "none");
  });
});
