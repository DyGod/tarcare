import { expect, test, type Page } from "@playwright/test";
import { comeBack, expectSoundAtAnySize, near, PASIG, useOwnNetwork } from "./page.ts";

test.beforeEach(useOwnNetwork);

// These depend on data/places.json, the made-up listings and tools/towns/made-up.ts.
const LARGEST = "/hospitals/metro-manila/quezon-city/";
const MANILA = "/hospitals/metro-manila/manila/";
// It is in no province.
const DAVAO = "/hospitals/davao-city/";
// None of its hospitals has a known HMO any more.
const LATER = "/hospitals/metro-manila/pateros/";
const ICARE = 9;

const main = (page: Page) => page.getByRole("main");
const link = (page: Page, name: string | RegExp) => main(page).getByRole("link", { name });
const part = (page: Page, id: string) => page.locator(`section[id="${id}"]`);

test("a town's page is sound, also with large text and on the smallest screen", async ({
  page,
}) => {
  for (const address of [LARGEST, MANILA, DAVAO, LATER]) {
    await page.goto(address);
    await expectSoundAtAnySize(page);
  }
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("someone finds the hospitals in one town that list their HMO", async ({ page }) => {
    await page.goto("/hospitals/");
    await link(page, "Metro Manila").click();
    await link(page, "Quezon City hospitals by HMO").click();
    await expect(page).toHaveURL(LARGEST);
    await expect(
      page.getByText(
        "If your HMO is missing at a hospital, we do not know if it is accepted there.",
      ),
    ).toBeInViewport();
    await page
      .getByRole("navigation", { name: "HMOs" })
      .getByRole("link", { name: "iCare", exact: true })
      .click();
    await expect(page).toHaveURL(`${LARGEST}#icare`);
    const icare = part(page, "icare");
    await expect(icare.getByRole("heading", { name: "iCare", exact: true })).toBeInViewport();
    await expect(icare.getByRole("listitem")).toHaveCount(ICARE);
    await expect(icare).toContainText("8 hospitals and 1 infirmary");
    await expect(icare.getByRole("listitem").last()).toContainText("Infirmary");
    await icare.getByRole("listitem").first().getByRole("link").first().click();
    await expect(page.locator(".hmos h3").filter({ hasText: /^iCare$/ })).toBeVisible();
    await link(page, "Quezon City hospitals by HMO").click();
    await expect(page).toHaveURL(LARGEST);
  });

  test("each hospital has its level and phone, a few HMOs, and with each HMO the day we checked", async ({
    page,
  }) => {
    await page.goto(LARGEST);
    const listed = part(page, "listed").locator(".towns > li").first();
    await expect(listed).toContainText(/Level 3/);
    await expect(listed.locator('a[href^="tel:+63"]')).toBeVisible();
    await expect(listed.locator(".preview")).toContainText(/^HMOs: Maxicare/);
    await expect(listed.locator(".preview .hmo-card").first()).toBeVisible();
    // In the part of one HMO, its card is only in the header.
    const maxicare = part(page, "maxicare");
    await expect(maxicare.locator(".hmo-card")).toHaveCount(1);
    await expect(maxicare.getByRole("heading").locator(".hmo-card")).toBeVisible();
    const places = maxicare.getByRole("listitem");
    await expect(places.getByTitle(/^Checked \d+ \w+ 20\d\d$/)).toHaveCount(await places.count());
    await expect(part(page, "infirmaries")).toContainText("may not have an ER");
  });
});

test("a city that is in no province has one page, with the way back to all hospitals", async ({
  page,
}) => {
  await page.goto(DAVAO);
  await expect(
    part(page, "icare").getByRole("heading", { name: "iCare", exact: true }),
  ).toBeVisible();
  await expect(link(page, "Davao del Sur")).toHaveAttribute("href", "/hospitals/davao-del-sur/");
  await expect(link(page, "All hospitals")).toBeVisible();
  expect((await page.goto(`${DAVAO}davao-city/`))?.status()).toBe(404);
});

test("a page that outlived its listings says only that we do not know", async ({ page }) => {
  await page.goto(LATER);
  await expect(
    page.getByText("We do not know yet which HMOs are accepted there."),
  ).toBeInViewport();
  await expect(part(page, "hmos")).toHaveCount(0);
  await expect(part(page, "outside").locator("li")).toHaveCount(3);
});

test("the buttons lead to the results and the nearest ER of that town", async ({ page }) => {
  for (const [address, town] of [
    [LARGEST, "Quezon City"],
    ["/hospitals/metro-manila/pasig-city/", "Pasig"],
    [DAVAO, "Davao City"],
  ] as const) {
    await page.goto(address);
    await part(page, "icare")
      .getByRole("link", { name: /^iCare near / })
      .click();
    await expect(near(page, town)).toBeVisible();
    await expect(page.locator("#asked")).toContainText(`iCare near ${town}`);
    await page.goto(address);
    await link(page, "Nearest ER to the center").click();
    await expect(page.locator("#asked")).toContainText(`Nearest ER near ${town}`);
    await expect(page.locator("#places h3")).toHaveCount(1);
  }
});

test("someone with another HMO on their phone sees the one they tapped", async ({ page }) => {
  await comeBack(page, PASIG, "maxicare");
  await page.goto(LARGEST);
  await part(page, "etiqa").getByRole("link", { name: "Etiqa near Quezon City" }).click();
  await expect(near(page, "Quezon City")).toBeVisible();
  await expect(page.locator("#linked-text")).toContainText("Etiqa");
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(LARGEST);
});
