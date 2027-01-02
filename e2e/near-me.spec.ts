import { expect, test } from "@playwright/test";
import {
  allowLocation,
  chooseHmo,
  comeBack,
  expectNothingCutOff,
  expectSound,
  near,
  neverLocate,
  PASIG,
  PASIG_ER,
  showHospitals,
  startTitle,
  useMyLocation,
  watchAddresses,
  useOwnNetwork,
} from "./page.ts";

test.beforeEach(useOwnNetwork);

const HONG_KONG = { latitude: 22.3, longitude: 114.17 };
const SANDAKAN = { latitude: 5.84, longitude: 118.117 };

test("shows the nearest places, with directions and a number to call", async ({ page }) => {
  await allowLocation(page, PASIG);
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  await chooseHmo(page);
  await expectSound(page);
  await useMyLocation(page);

  await expect(near(page, "you")).toBeFocused();
  const rows = page.locator("#places > li");
  expect(await rows.count()).toBeGreaterThan(5);
  await expect(rows.first().getByTitle(/^Checked \d+ [A-Z][a-z]+/)).toBeVisible();
  const metres = await page.locator("[data-km]").evaluateAll((all) =>
    all.map(({ textContent }) => {
      const [amount, unit] = textContent.split(/\s/);
      return Number(amount) * (unit === "km" ? 1000 : 1);
    }),
  );
  expect(metres).toEqual(metres.toSorted((a, b) => a - b));
  await expect(rows.first().getByRole("link", { name: /^Directions to / })).toHaveAttribute(
    "href",
    /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=14\.\d+%2C121\.\d+$/,
  );
  await expect(page.getByRole("link", { name: /^Call / }).first()).toHaveAttribute(
    "href",
    /^tel:\+63\d{9,10}$/,
  );
  await expectSound(page);
  expect(problems).toEqual([]);
});

test("opened over plain HTTP, the site moves to HTTPS, where it can find them", async ({
  page,
  baseURL,
}) => {
  // Our own server under another name, because a browser trusts localhost without HTTPS.
  await page.route(/^https?:\/\/tarcare\.test\//, async (route) => {
    const { pathname } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${baseURL ?? ""}${pathname}` }) });
  });
  await allowLocation(page, PASIG);
  for (const address of ["/report/", "/terms/", "/hospitals/652/", "/"]) {
    await page.goto(`http://tarcare.test${address}`);
    await expect(page).toHaveURL(`https://tarcare.test${address}`);
  }
  await page.getByRole("button", { name: "Nearest ER now" }).click();
  await expect(near(page, "you")).toBeVisible();
  // A link from the page of a hospital keeps what it is about.
  await page.goto("http://tarcare.test/report/#at=652");
  await expect(page).toHaveURL("https://tarcare.test/report/");
  await expect(page.locator("#report-place")).toContainText("University of the East");
});

test("every page tells the browser to use only HTTPS from then on", async ({ request }) => {
  for (const address of ["/", "/hospitals/1/", "/report", "/no-such-page"]) {
    const headers = (await request.get(address, { maxRedirects: 0 })).headers();
    expect(headers["strict-transport-security"], address).toBe("max-age=31536000");
  }
});

test("fits a small screen with text at twice the size", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await expectSound(page);
  await expectNothingCutOff(page);
  await page.getByRole("button", { name: "My HMO" }).click();
  await expectSound(page);
  await expectNothingCutOff(page);
  await page.getByRole("button", { name: "Intellicare" }).click();
  await useMyLocation(page);
  await showHospitals(page);
  await expect(near(page, "you")).toBeVisible();
  await expectSound(page);
  await expectNothingCutOff(page);
});

test("a card says all it knows, also to whoever cannot see it, and nothing that it does not", async ({
  page,
}) => {
  await page.route("**/api/nearby", async (route) => {
    const response = await route.fetch();
    const answer = (await response.json()) as { places: object[] };
    const [first, ...rest] = answer.places;
    const other = { phone: null, kind: "infirmary", level: null, town: "Taguig" };
    const phone = { show: "(02) 8123 4567", dial: "+63281234567" };
    const known = { level: 3, kind: "hospital", town: "Pasig City", checked: "2024-12-22", phone };
    const places = [{ ...first, ...known }, { ...first, ...known, ...other }, ...rest];
    await route.fulfill({ response, json: { ...answer, places } });
  });
  await comeBack(page);
  const cards = page.locator("#places > li");
  const [known, other] = [cards.nth(0), cards.nth(1)];
  await expect(known.locator(".where")).toHaveText(/^[\d.]+\skm Pasig City$/);
  for (const [card, short, whole] of [
    [known, "L3", "Level 3"],
    [other, "Inf", "Infirmary"],
  ] as const) {
    await expect(card.getByText(short, { exact: true })).toBeVisible();
    await expect(card.locator(".meta")).toMatchAriaSnapshot(
      `- paragraph: /${whole} Checked 22 Dec 2024/`,
    );
  }
  await expect(known.locator("small").getByText("(02) 8123 4567")).toBeVisible();
  await expect(known.getByRole("link", { name: /^Call .+, \(02\) 8123 4567$/ })).toBeVisible();
  await expect(other.getByRole("button", { name: "We have no phone number" })).toBeDisabled();
  await expect(other.getByRole("link", { name: /^Call/ })).toBeHidden();

  // The text can be large and the day can have a year. The icon to suggest an update stays beside it.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  for (const card of [known, other]) {
    const day = await card.locator("[data-checked]").boundingBox();
    const update = await card.getByRole("link", { name: /^Suggest an update for / }).boundingBox();
    expect(update?.x).toBeGreaterThan(day?.x ?? Infinity);
  }

  // Without an HMO, nobody asked if one was checked.
  await page.getByRole("button", { name: /Change HMO or place$/ }).click();
  await page.getByRole("button", { name: "Nearest ER now" }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.getByRole("link", { name: /^Suggest an update for / })).toBeVisible();
  await expect(cards).not.toContainText("Checked");
});

test("without an HMO, the API lists every hospital around Pasig City Hall", async ({ request }) => {
  const at = { lat: PASIG.latitude, lon: PASIG.longitude };
  const response = await request.post("/api/nearby", { data: at });
  const { places } = (await response.json()) as { places: { name: string }[] };
  const names = places.map(({ name }) => name);
  expect(names[0]).toBe(PASIG_ER);
  expect(names).toContain("Pasig City General Hospital");
});

test("the terms say what a missing HMO means", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Terms" }).click();
  await expect(page.getByRole("heading", { name: "Terms", level: 1 })).toBeVisible();
  await expect(page.getByText("It does not mean the hospital refuses it.")).toBeVisible();
  await expect(page.getByText(/"Checked 22 Dec"/)).toBeVisible();
  await expectSound(page);
});

test("never puts the location in an address", async ({ page }) => {
  await allowLocation(page, PASIG);
  const addresses = watchAddresses(page);
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(near(page, "you")).toBeVisible();
  expect((await addresses()).filter((one) => /14\.5605|121\.0765/.test(one))).toEqual([]);
});

test("goes back to the start, and a refresh keeps the list", async ({ page }) => {
  await allowLocation(page, PASIG);
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(near(page, "you")).toBeVisible();
  await page.reload();
  await expect(near(page, "you")).toBeVisible();
  await page.getByRole("button", { name: "Maxicare near my location Change HMO or place" }).click();
  await expect(startTitle(page)).toBeFocused();
});

for (const [city, at] of Object.entries({ "Hong Kong": HONG_KONG, Sandakan: SANDAKAN }))
  test(`says so outside the Philippines, in ${city}`, async ({ page }) => {
    await allowLocation(page, at);
    await chooseHmo(page);
    await useMyLocation(page);
    await expect(
      page.getByRole("heading", { name: "You are outside the Philippines" }),
    ).toBeVisible();
  });

test("offers another way while the browser still waits for permission", async ({ page }) => {
  await page.clock.install();
  await neverLocate(page);
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(page.getByText("Finding you", { exact: true })).toBeFocused();
  await page.clock.runFor(5_000);
  await expect(page.getByText("Still finding you.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Search Google Maps" })).toBeVisible();
});

test("says when the signal is slow, then gives up", async ({ page }) => {
  test.setTimeout(40_000);
  await allowLocation(page, PASIG);
  await page.route("**/api/nearby", () => undefined);
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(page.getByText("Still looking. Your signal may be slow.")).toBeVisible({
    timeout: 8_000,
  });
  await expect(page.getByRole("link", { name: "Search Google Maps" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No connection" })).toBeVisible({
    timeout: 15_000,
  });
});

for (const [width, height] of [
  [740, 360],
  [568, 320],
] as const)
  test(`on ${width} by ${height}, a slow search shows the ways out without scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install();
    await comeBack(page);
    await expect(near(page, "you")).toBeVisible();
    const ways = [
      page.getByRole("button", { name: "Type a place" }),
      page.getByRole("link", { name: "Search Google Maps" }),
    ];
    const last = page.getByRole("button", { name: "Show the last results" });
    await neverLocate(page);
    for (const hasLast of [true, false]) {
      if (!hasLast)
        await page.evaluate(() => {
          localStorage.removeItem("last");
        });
      await page.reload();
      await expect(page.getByText("Finding you", { exact: true })).toBeVisible();
      await page.clock.runFor(5_000);
      await expect(last).toBeVisible({ visible: hasLast });
      for (const way of hasLast ? [last, ...ways] : ways)
        await expect(way).toBeInViewport({ ratio: 1 });
    }
  });

test("does not blame the signal for our own fault", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.route("**/api/nearby", (route) => route.fulfill({ status: 500, body: "Down" }));
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeFocused();
});

test("a wrong address gets a page that leads home", async ({ page }) => {
  expect((await page.goto("/nowhere"))?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Find the nearest hospital" })).toBeVisible();
  await expectSound(page);
});

test("can try again after the signal drops", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.route("**/api/nearby", (route) => route.abort());
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(page.getByRole("heading", { name: "No connection" })).toBeVisible();
  await page.unroute("**/api/nearby");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(near(page, "you")).toBeVisible();
});

test("the API refuses anything that is not a location, and an HMO it does not know", async ({
  request,
}) => {
  const headers = { "Content-Type": "application/json" };
  for (const data of [
    "not json",
    "{}",
    '{"lat":"14","lon":"121"}',
    '{"lat":999,"lon":121}',
    '{"lat":14.6,"lon":121,"hmo":"philhealth"}',
    '{"lat":14.6,"lon":121,"hmo":null}',
  ])
    expect((await request.post("/api/nearby", { headers, data })).status()).toBe(400);
  const huge = await request.post("/api/nearby", { headers, data: " ".repeat(2_000) });
  expect(huge.status()).toBe(413);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("still says what this is and links to a map", async ({ page }) => {
    await page.goto("/");
    await expect(startTitle(page)).toBeVisible();
    await expect(page.getByRole("link", { name: "Search Google Maps" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Show hospitals" })).toBeHidden();
  });
});
