import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Pasig City Hall
const PASIG = { latitude: 14.5605, longitude: 121.0765 };
const DUMAGUETE = { latitude: 9.307, longitude: 123.308 };
const ILOILO = { latitude: 10.7202, longitude: 122.5621 };

async function allowLocation(page: Page, geolocation: { latitude: number; longitude: number }) {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation(geolocation);
}
const useMyLocation = (page: Page) => page.getByRole("button", { name: "Use my location" }).click();

async function expectSound(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

test("shows the nearest places, with directions and a number to call", async ({ page }) => {
  await allowLocation(page, PASIG);
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  await page.goto("/");
  await expectSound(page);
  await useMyLocation(page);

  await expect(page.getByRole("heading", { name: "Nearest to you" })).toBeFocused();
  const rows = page.locator("#places > li");
  await expect(rows).toHaveCount(20);
  const metres = await page.locator("[data-km]").evaluateAll((all) =>
    all.map(({ textContent }) => {
      const [amount, unit] = textContent.split(" ");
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
  // Nothing was stopped by the content security policy.
  expect(problems).toEqual([]);
});

test("fits a small screen with text at twice the size", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await expectSound(page);
  await useMyLocation(page);
  await expect(page.getByRole("heading", { name: "Nearest to you" })).toBeVisible();
  await expectSound(page);
  const cutOff = await page
    .locator(".act:visible")
    .evaluateAll((all) =>
      all.filter((one) => one.scrollWidth > one.clientWidth).map(({ textContent }) => textContent),
    );
  expect(cutOff).toEqual([]);
});

test("lists the hospitals around Pasig City Hall", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.goto("/");
  await useMyLocation(page);
  const names = page.locator("#places h3");
  await expect(names.first()).toHaveText("Rizal Medical Center");
  await expect(names.filter({ hasText: "Pasig City General Hospital" })).toBeVisible();
});

test("the terms say what a missing HMO means", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Terms" }).click();
  await expect(page.getByRole("heading", { name: "Terms", level: 1 })).toBeVisible();
  await expect(page.getByText("It does not mean the hospital refuses it.")).toBeVisible();
  await expectSound(page);
});

test("never puts the location in an address", async ({ page }) => {
  await allowLocation(page, PASIG);
  const addresses: string[] = [];
  page.on("request", (request) => addresses.push(request.url()));
  await page.goto("/");
  await useMyLocation(page);
  await expect(page.getByRole("heading", { name: "Nearest to you" })).toBeVisible();
  expect(addresses.filter((address) => /14\.56|121\.07/.test(address))).toEqual([]);
  expect(page.url()).not.toMatch(/14\.56|121\.07/);
});

test("goes back to the start, and a refresh keeps the list", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.goto("/");
  await useMyLocation(page);
  await expect(page.getByRole("heading", { name: "Nearest to you" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Nearest to you" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("button", { name: "Use my location" })).toBeVisible();
});

test("offers another way when location is refused", async ({ page }) => {
  await page.context().clearPermissions();
  await page.goto("/");
  await useMyLocation(page);
  await expect(page.getByRole("heading", { name: "Location is off" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Search Google Maps" })).toBeVisible();
  await expectSound(page);
});

for (const [city, at] of Object.entries({ Iloilo: ILOILO, Dumaguete: DUMAGUETE }))
  test(`says so outside the area, in ${city}`, async ({ page }) => {
    await allowLocation(page, at);
    await page.goto("/");
    await useMyLocation(page);
    await expect(page.getByRole("heading", { name: "We are not there yet" })).toBeVisible();
  });

test("offers another way while the browser still waits for permission", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = () => undefined;
  });
  await page.goto("/");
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
  await page.goto("/");
  await useMyLocation(page);
  await expect(page.getByText("Still looking. Your signal may be slow.")).toBeVisible({
    timeout: 8_000,
  });
  await expect(page.getByRole("link", { name: "Search Google Maps" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No connection" })).toBeVisible({
    timeout: 15_000,
  });
});

test("does not blame the signal for our own fault", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.route("**/api/nearby", (route) => route.fulfill({ status: 500, body: "Down" }));
  await page.goto("/");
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
  await page.goto("/");
  await useMyLocation(page);
  await expect(page.getByRole("heading", { name: "No connection" })).toBeVisible();
  await page.unroute("**/api/nearby");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Nearest to you" })).toBeVisible();
});

test("the API refuses anything that is not a location", async ({ request }) => {
  for (const data of ["not json", "{}", '{"lat":"14","lon":"121"}', '{"lat":999,"lon":121}'])
    expect((await request.post("/api/nearby", { data })).status()).toBe(400);
  const huge = await request.post("/api/nearby", { data: " ".repeat(2_000) });
  expect(huge.status()).toBe(413);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("still says what this is and links to a map", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Find the nearest hospital" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Search Google Maps" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Use my location" })).toBeHidden();
  });
});
