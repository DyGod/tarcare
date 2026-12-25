import { expect, test, type Page } from "@playwright/test";
import {
  chooseHmo,
  comeBack,
  expectNothingCutOff,
  expectSound,
  filesOnPhone,
  near,
  readTheForm,
  useOwnNetwork,
} from "./page.ts";

test.beforeEach(useOwnNetwork);

// These depend on data/places.json and the made-up listings.
const MANY = { address: "/hospitals/659/", listed: 11 };
const NO_HMO = "/hospitals/1/";
// The only one within reach that lists Maxicare, and its own nearest ER.
const LONE = "/hospitals/127/";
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
  await expect(page).toHaveURL("/#hmo=maxicare&near=659&others=1");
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
    page.getByRole("heading", {
      name: /^No other Maxicare .* confirmed near Abra Provincial Hospital yet$/,
    }),
  ).toBeVisible();
});

test("others near a hospital never hide that it is also the nearest ER", async ({ page }) => {
  await page.goto(LONE);
  const name = await title(page).innerText();
  await link(page, "Find other hospitals near here").click();
  await page.locator("#which").getByRole("button", { name: "Maxicare" }).click();
  // It lists Maxicare itself, and no other hospital within reach does.
  await expect(
    page.getByRole("heading", { name: `No other Maxicare hospital confirmed near ${name} yet` }),
  ).toBeVisible();
  await expect(page.locator("#places h3").first()).toBeVisible();
  await expect(page.locator("#places h3").filter({ hasText: name })).toHaveCount(0);
  const er = page.locator("#risk");
  await expect(er).toContainText(name);
  await expect(er.getByRole("link", { name: `Directions to ${name}` })).toBeVisible();
});

test("while the hospital is looked up, and when that fails, nothing they picked is lost", async ({
  page,
}) => {
  await page.goto(MANY.address);
  const name = await title(page).innerText();
  let answer = () => {};
  const asked = new Promise<void>((done) => (answer = done));
  await page.route("**/api/places", async (route) => {
    await asked;
    await route.abort();
  });
  await link(page, "Find other hospitals near here").click();
  await page.locator("#which").getByRole("button", { name: "Maxicare" }).click();
  await expect(page.getByRole("status").getByText("Finding the hospital")).toBeVisible();
  await expect(page.locator("#asked")).toContainText("Maxicare near the hospital you came from");
  answer();
  await expect(page.getByRole("heading", { name: "No connection" })).toBeVisible();
  await expectSound(page);
  await page.goBack();
  await expect(
    page.getByRole("button", { name: "My place The hospital you came from" }),
  ).toBeVisible();
  await expectSound(page);
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await expect(page.getByRole("heading", { name: "No connection" })).toBeVisible();
  await page.unroute("**/api/places");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(near(page, name)).toBeVisible();
  await page.reload();
  await expect(near(page, name)).toBeVisible();
});

test("the hospital they had open is known without a signal", async ({ page }) => {
  await chooseHmo(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.goto(MANY.address);
  const name = await title(page).innerText();
  await page.context().setOffline(true);
  await link(page, "Report a change").click();
  await expect(page.getByRole("button", { name: /^Hospital / })).toContainText(name);
  await page.context().setOffline(false);
});

test("a report says when the hospital could not be looked up, and tries again", async ({
  page,
}) => {
  await page.goto(MANY.address);
  const name = await title(page).innerText();
  await page.route(`**${MANY.address}`, (route) => route.abort());
  await link(page, "Report a change").click();
  const place = page.getByRole("button", { name: /^Hospital / });
  await expect(place).toHaveAccessibleDescription(
    "No connection. Check your signal, then try again.",
  );
  await expectSound(page);
  await page.getByLabel("HMO", { exact: true }).selectOption("PhilCare");
  await page.waitForFunction(() => JSON.stringify(history.state).includes("philcare"));
  await page.reload();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute(`**${MANY.address}`);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(place).toContainText(name);
  await expect(place).toHaveAccessibleDescription("");
  await expect(page.getByLabel("HMO", { exact: true })).toHaveValue("philcare");
  await expect(page).toHaveURL("/report/");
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
  await readTheForm(page);
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText(`PhilCare at ${name}`)).toBeVisible();
});

test("a link to a hospital that is not there opens the page as usual", async ({ page }) => {
  for (const hash of ["#at=999999", "#at=x", "#at=1/../terms"]) {
    await page.goto("about:blank");
    await page.goto(`/report/${hash}`);
    await expect(page.getByRole("button", { name: "Hospital Choose" })).toBeVisible();
    await expect(page.locator("#unstarted")).toBeHidden();
  }
  await comeBack(page);
  await page.goto("about:blank");
  await page.goto("/#near=999999&others=1");
  await expect(
    page.getByText("We do not know where that hospital is. Type a place instead."),
  ).toBeVisible();
});

test("the service worker leaves the pages of hospitals to the network", async ({ page }) => {
  await chooseHmo(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const response = await page.goto(MANY.address);
  expect(response?.fromServiceWorker()).toBe(false);
  await expect(page.locator(".hmos li")).toHaveCount(MANY.listed);
  const kept = await filesOnPhone(page);
  expect(kept).toContain("/report/");
  expect(kept.filter((file) => /hospitals|pictures/.test(file))).toEqual([]);
});
