import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { chooseHmo, comeBack, expectNothingCutOff, expectSound, near } from "./page.ts";

// Each test is someone on another network, so that the limit of one does not stop the next.
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "CF-Connecting-IP": `test-${randomUUID()}` });
});

// These depend on data/places.json and the made-up listings.
const MANY = { address: "/hospitals/659/", listed: 11 };
const NO_HMO = "/hospitals/1/";
const NO_POINT = "/hospitals/2/";
const INFIRMARY = "/hospitals/337/";
const PROVINCE = "/hospitals/metro-manila/";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const link = (page: Page, name: string) => page.getByRole("main").getByRole("link", { name });
const watchFaults = (page: Page) => {
  const faults: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") faults.push(message.text());
  });
  page.on("pageerror", ({ message }) => faults.push(message));
  return faults;
};

test("each kind of page is sound, also with large text and on the smallest screen", async ({
  page,
}) => {
  const faults = watchFaults(page);
  for (const address of [MANY.address, NO_HMO, NO_POINT, INFIRMARY, PROVINCE, "/hospitals/"]) {
    await page.goto(address);
    await expectSound(page);
    const size = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await expectSound(page);
    await expectNothingCutOff(page);
    if (size) await page.setViewportSize(size);
  }
  // The data for search engines is no script, so the security policy lets it be.
  expect(faults).toEqual([]);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("someone gets from the first page to a hospital and its HMOs", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("contentinfo").getByRole("link", { name: "All hospitals" }).click();
    await link(page, "Metro Manila").click();
    await page.locator(`a[href="${MANY.address}"]`).click();
    await expect(page).toHaveURL(MANY.address);
    await expect(page.locator(".hmos li")).toHaveCount(MANY.listed);
    await expect(page.locator(".hmos li").first()).toContainText(
      /From the hospital's website\. Checked \d+ \w+ \d{4}/,
    );
    await expect(link(page, "Directions")).toBeVisible();
    await expect(link(page, "Call")).toHaveAttribute("href", /^tel:\+63/);
    await expect(page.getByText("A plan can still exclude a hospital.")).toBeVisible();
  });

  test("a hospital that is not on the map gets no directions", async ({ page }) => {
    await page.goto(NO_POINT);
    await expect(link(page, "Directions")).toHaveCount(0);
    await expect(link(page, "Search Google Maps")).toHaveAttribute("href", /search.*Bangued/);
    await expect(
      page.getByText("We do not know yet which HMOs it takes. Call and ask."),
    ).toBeVisible();
  });
});

test("a result leads to the hospital's page, and Back to the results", async ({ page }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  const name = await page.locator("#places h3").first().innerText();
  await page.getByRole("link", { name: `Details of ${name}` }).press("Enter");
  await expect(title(page)).toHaveText(name);
  await page.goBack();
  await expect(near(page, "you")).toBeVisible();
});

test("finding others near a hospital starts from it, and Back leads to it again", async ({
  page,
}) => {
  await page.goto(MANY.address);
  const name = await title(page).innerText();
  await link(page, "Find other hospitals near here").click();
  await page.locator("#which").getByRole("button", { name: "Maxicare" }).click();
  await expect(near(page, name)).toBeVisible();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(page.getByRole("button", { name: `My place ${name}` })).toBeVisible();
  await page.goBack();
  await expect(title(page)).toHaveText(name);
});

test("someone who allows their location still gets what is near the hospital", async ({ page }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await page.goto(NO_HMO);
  await link(page, "Find other hospitals near here").click();
  await expect(
    page.getByRole("heading", { name: /confirmed near Abra Provincial Hospital yet$/ }),
  ).toBeVisible();
});

test("a report has the hospital filled in, also for one that is not on the map", async ({
  page,
}) => {
  await page.goto(NO_POINT);
  const name = await title(page).innerText();
  await link(page, "Report a change").click();
  const place = page.getByRole("button", { name: /^Hospital / });
  await expect(place).toContainText(name);
  await expect(place).toContainText("Bangued, Abra");
  await expect(page).toHaveURL("/report/");
  await page.reload();
  await expect(place).toContainText(name);
  await page.getByLabel("HMO", { exact: true }).selectOption("PhilCare");
  await page.getByLabel("Yes", { exact: true }).check();
  await page.getByLabel("I called the hospital").check();
  await page.waitForFunction(() => performance.now() > 2_100, null, { polling: 100 });
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText(`PhilCare at ${name}`)).toBeVisible();
});

test("a link to a hospital that is not there opens the page as usual", async ({ page }) => {
  for (const hash of ["#hospital-999999", "#hospital-x", "#hospital-1/../terms"]) {
    await page.goto("about:blank");
    await page.goto(`/report/${hash}`);
    await expect(page.getByRole("button", { name: "Hospital Choose" })).toBeVisible();
    await expect(page.locator("#unstarted")).toBeHidden();
  }
});

test("the service worker leaves the pages of hospitals to the network", async ({ page }) => {
  await chooseHmo(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const response = await page.goto(MANY.address);
  expect(response?.fromServiceWorker()).toBe(true);
  await expect(page.locator(".hmos li")).toHaveCount(MANY.listed);
  const kept = await page.evaluate(async () => {
    const files = [];
    for (const name of await caches.keys())
      for (const { url } of await (await caches.open(name)).keys())
        files.push(new URL(url).pathname);
    return files;
  });
  expect(kept).toContain("/report/");
  expect(kept.filter((file) => /hospitals/.test(file))).toEqual([]);
});
