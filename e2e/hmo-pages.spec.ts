import { expect, test, type Page } from "@playwright/test";
import {
  allowLocation,
  countLocating,
  expectSoundAtAnySize,
  near,
  PASIG,
  startTitle,
  useOwnNetwork,
} from "./page.ts";

test.beforeEach(useOwnNetwork);

// These depend on the made-up listings.
const MAXICARE = "/hmo/maxicare/";
const QUEZON_CITY = "quezon-city";

const main = (page: Page) => page.getByRole("main");
const part = (page: Page, id: string) => page.locator(`section[id="${id}"]`);

test("the page of HMOs and the page of one are sound, also with large text and on the smallest screen", async ({
  page,
}) => {
  for (const address of ["/hmo/", MAXICARE]) {
    await page.goto(address);
    await expectSoundAtAnySize(page);
  }
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("someone finds the hospitals of one HMO from the list of all hospitals, and goes to one of them", async ({
    page,
  }) => {
    await page.goto("/hospitals/");
    await main(page).getByRole("link", { name: "All HMOs" }).click();
    await expect(page).toHaveURL("/hmo/");
    await expect(page.getByRole("heading", { level: 1, name: "Hospitals by HMO" })).toBeVisible();
    await expect(main(page).getByRole("listitem")).toHaveCount(8);
    await main(page).getByRole("link", { name: "Maxicare" }).click();
    await expect(page).toHaveURL(MAXICARE);
    await expect(
      page.getByRole("heading", { level: 1, name: "Maxicare accredited hospitals we know of" }),
    ).toBeVisible();
    await expect(page).toHaveTitle("Maxicare accredited hospitals by city: TarCare");
    await expect(page.getByText("This is not Maxicare's own page")).toBeVisible();
    await expect(page.getByText("A plan can still exclude a hospital.")).toBeVisible();
    await expect(
      page.getByText(
        "If Maxicare is missing at a hospital, we do not know if it is accepted there.",
      ),
    ).toBeVisible();
    await expect(page.locator(".to-er")).toBeVisible();
    await main(page)
      .getByRole("navigation", { name: "Where" })
      .getByRole("link", { name: "Quezon City" })
      .click();
    await expect(page).toHaveURL(`${MAXICARE}#${QUEZON_CITY}`);
    const group = part(page, QUEZON_CITY);
    await expect(
      group.getByRole("heading", { name: "Maxicare hospitals in Quezon City" }),
    ).toBeInViewport();
    const first = group.getByRole("listitem").first();
    await expect(first).toContainText("Quezon City");
    await expect(first).toContainText(/Level \d/);
    await expect(first.getByTitle(/^Checked \d+ \w+ 20\d\d$/)).toBeVisible();
    await expect(first.locator('a[href^="tel:+63"]')).toBeVisible();
    await first.getByRole("link").first().click();
    await expect(page.getByRole("heading", { name: "Maxicare", exact: true })).toBeVisible();
    // The name of the HMO leads back.
    await page.getByRole("link", { name: "Maxicare", exact: true }).click();
    await expect(page).toHaveURL(MAXICARE);
  });

  test("an infirmary is marked, and counted apart from the hospitals", async ({ page }) => {
    await page.goto(MAXICARE);
    const infirmary = main(page)
      .getByRole("listitem")
      .filter({ hasText: /Infirmary/ })
      .first();
    await expect(infirmary).toBeVisible();
    await expect(
      main(page)
        .getByText(/We know of \d+ hospitals? and \d+ infirmar/)
        .first(),
    ).toBeVisible();
  });
});

test("someone with a keyboard reaches the page of an HMO from the start, and the list from there", async ({
  page,
}) => {
  await page.goto("/");
  const link = page.getByRole("navigation", { name: "Every hospital we know for an HMO" });
  await link.getByRole("link", { name: "Maxicare" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(MAXICARE);
  const jump = main(page)
    .getByRole("navigation", { name: "Where" })
    .getByRole("link", { name: "Quezon City" });
  await jump.focus();
  await page.keyboard.press("Enter");
  await expect(part(page, QUEZON_CITY)).toBeInViewport();
  // While the page still loads, the browser waits to follow a link within it. It then takes the focus
  // off the link and starts from the part, and a Tab before that moves on from the link and is lost.
  await expect(jump).not.toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toBeVisible();
  await expect(page.locator(":focus")).toBeInViewport();
});

test("the button to the nearest one opens the start with the HMO, and asks for no location by itself", async ({
  page,
}) => {
  const count = await countLocating(page);
  await page.goto(MAXICARE);
  const button = main(page).getByRole("link", { name: "Nearest Maxicare hospital to me" });
  await expect(button).toHaveAttribute("href", "/#hmo=maxicare&near=here");
  await button.click();
  await expect(startTitle(page)).toBeVisible();
  // Both answers are filled in, and the results wait for a tap on "Show hospitals", which is what asks.
  await expect(page.locator("#my-hmo")).toContainText("Maxicare");
  await expect(page.locator("#my-place")).toContainText("My location");
  await expect(page.getByRole("button", { name: "Show hospitals" })).toBeVisible();
  expect(count()).toBe(0);
});

test("when the phone already allows the location, the same button goes on to the results", async ({
  page,
}) => {
  await allowLocation(page, PASIG);
  await page.goto(MAXICARE);
  await main(page).getByRole("link", { name: "Nearest Maxicare hospital to me" }).click();
  await expect(near(page, "you")).toBeVisible();
  await expect(page.locator("#asked")).toContainText("Maxicare near my location");
});

test("the links to these pages are on the start, provinces, hospitals and towns, and not in the foot", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("navigation", { name: "Every hospital we know for an HMO" }).getByRole("link"),
  ).toHaveCount(8);
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "HMOs" })).toHaveCount(0);
  await page.goto("/hospitals/metro-manila/");
  await expect(
    page.getByRole("navigation", { name: "Hospitals by HMO" }).getByRole("link", { name: "Etiqa" }),
  ).toHaveAttribute("href", "/hmo/etiqa/");
  await page.goto("/hospitals/metro-manila/quezon-city/");
  await expect(
    part(page, "icare").getByRole("link", { name: "All iCare hospitals" }),
  ).toHaveAttribute("href", "/hmo/icare/");
  await page.goto("/hospitals/659/");
  await expect(
    main(page).locator(".hmos").getByRole("link", { name: "Maxicare", exact: true }),
  ).toHaveAttribute("href", MAXICARE);
});
