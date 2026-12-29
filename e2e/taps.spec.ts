import {
  expect,
  test,
  type Locator,
  type Page,
  type Request,
  type Response,
} from "@playwright/test";
import { allowLocation, comeBack, ER_PAGES, near, PASIG, useOwnNetwork } from "./page.ts";
import { answerTiles } from "./tiles.ts";

test.beforeEach(useOwnNetwork);
test.beforeEach(async ({ context }) => {
  await context.route("https://www.google.com/**", (route) => route.fulfill({ body: "Maps" }));
});

// This depends on data/places.json.
const HOSPITAL = "/hospitals/659/";

const isTap = (one: Request | Response) => one.url().endsWith("/api/tap");
const way = (within: Page | Locator, name: string | RegExp) => within.getByRole("link", { name });

// Directions opens a new tab, and Call the phone, which a test browser does not have.
async function takeWay(page: Page, link: Locator, kind: "directions" | "call") {
  if (kind === "call") {
    await link.click();
    return;
  }
  const href = (await link.getAttribute("href")) ?? "";
  const [opened] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  await expect(opened).toHaveURL(href);
  await opened.close();
}

// What the server gets of one tap: its kind and the kind of page, and nothing about the page or the person.
async function expectCounted(page: Page, kind: string, where: string, act: () => Promise<unknown>) {
  // At once, because after the tap WebKit now and then says that the page is closed.
  const sent = page.waitForRequest(isTap).then(async (request) => ({
    asked: [request.method(), request.postData()],
    headers: await request.allHeaders(),
  }));
  const answered = page.waitForResponse(isTap);
  await act();
  const { asked, headers } = await sent;
  expect(asked).toEqual(["POST", JSON.stringify({ kind, page: where })]);
  expect(headers).not.toHaveProperty("referer");
  expect(headers).not.toHaveProperty("cookie");
  // The tests make up the address of the network, and its random id can have a 659 in it.
  const real = { ...headers, "cf-connecting-ip": null };
  expect(JSON.stringify(real)).not.toMatch(/659|maxicare|pasig/i);
  expect((await answered).status()).toBe(204);
}

const giveCookie = (page: Page, url = "") =>
  page.context().addCookies([{ name: "who", value: "me", url }]);

test("Directions and Call are counted in the list, beside the ER and on the map", async ({
  page,
  baseURL,
}) => {
  await answerTiles(page.context());
  await giveCookie(page, baseURL);
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  const expectBoth = async (within: Locator) => {
    for (const kind of ["directions", "call"] as const) {
      const name = kind === "call" ? /^Call / : /^Directions to /;
      await expectCounted(page, kind, "home", () => takeWay(page, way(within, name).first(), kind));
    }
  };
  await expectBoth(page.locator("#risk"));
  await expectBoth(page.locator("#places"));
  await page.getByRole("button", { name: "Show map" }).click();
  await expect(page.locator("#map .pin").first()).toBeVisible();
  await expect(page.locator("#map-text")).toBeEmpty();
  await page.locator("#map .pin").nth(1).click();
  await expectBoth(page.locator("#chosen"));
});

test("Directions, the picture, Call and Share are counted on the page of a hospital", async ({
  page,
  baseURL,
}) => {
  await giveCookie(page, baseURL);
  await page.goto(`${HOSPITAL}#hmo=maxicare&near=pasig`);
  const main = page.getByRole("main");
  const share = main.getByRole("button", { name: "Share" });
  await expect(share).toBeVisible();
  await expectCounted(page, "directions", "hospital", () =>
    takeWay(page, way(main, "Directions"), "directions"),
  );
  await expectCounted(page, "directions", "hospital", () =>
    takeWay(page, way(main, /^Map with/), "directions"),
  );
  await expectCounted(page, "call", "hospital", () => way(main, "Call").press("Enter"));
  await expectCounted(page, "share", "hospital", () => share.click());
});

for (const [where, er] of [
  ["er", ER_PAGES.en],
  ["er-tl", ER_PAGES.fil],
] as const)
  test(`a tap on ${er.path} says only that it was on the page ${where}`, async ({ page }) => {
    await allowLocation(page, PASIG);
    await page.goto(er.path);
    // The phone already allows the location, so the page goes on to the answer by itself.
    await expect(near(page, "you")).toBeVisible();
    await expectCounted(page, "directions", where, () =>
      takeWay(page, way(page.locator("#places"), /^Directions to /), "directions"),
    );
  });

test("nothing else that is tapped is counted", async ({ page }) => {
  let count = 0;
  page.on("request", (request) => (count += Number(isTap(request))));
  await comeBack(page);
  await page.locator("#places h3").getByRole("link").first().click();
  await page.getByRole("main").getByRole("heading", { level: 1 }).click();
  await way(page.getByRole("main"), "Suggest an update").click();
  await expect(page).toHaveURL(/\/report\//);
  expect(count).toBe(0);
});

for (const [when, stop] of [
  ["counting is down", (page: Page) => page.route("**/api/tap", (r) => r.fulfill({ status: 500 }))],
  ["counting is blocked", (page: Page) => page.route("**/api/tap", (route) => route.abort())],
  ["counting never answers", (page: Page) => page.route("**/api/tap", () => undefined)],
  ["the signal is gone", (page: Page) => page.context().setOffline(true)],
] as const)
  test(`when ${when}, every tap works the same`, async ({ page }) => {
    const faults: string[] = [];
    page.on("pageerror", ({ message }) => faults.push(message));
    await page.goto(HOSPITAL);
    await stop(page);
    const main = page.getByRole("main");
    await takeWay(page, way(main, "Directions"), "directions");
    await takeWay(page, way(main, "Call"), "call");
    await page.evaluate(() => {
      Reflect.deleteProperty(Navigator.prototype, "share");
      navigator.clipboard.writeText = () => Promise.resolve();
    });
    await main.getByRole("button", { name: "Share" }).click();
    await expect(main.getByRole("status")).toHaveText("Link copied. Paste it in a message.");
    expect(faults).toEqual([]);
  });

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("Directions works, and nothing is counted", async ({ page }) => {
    let count = 0;
    page.on("request", (request) => (count += Number(isTap(request))));
    await page.goto(HOSPITAL);
    await takeWay(page, way(page.getByRole("main"), "Directions"), "directions");
    expect(count).toBe(0);
  });
});
