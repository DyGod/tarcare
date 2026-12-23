import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// Pasig City Hall
export const PASIG = { latitude: 14.5605, longitude: 121.0765 };
/** The closest hospital to it. A corrected position in data/place-edits.json can change this. */
export const PASIG_ER = "Prime Hospital and Medical Center - Pasig";

export async function allowLocation(
  page: Page,
  geolocation: { latitude: number; longitude: number },
) {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation(geolocation);
}

/** Answers the first question of a new visit. The second one, the place, then opens by itself. */
export async function chooseHmo(page: Page, hmo = "Maxicare") {
  await page.goto("/");
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await page.locator("#which").getByRole("button", { name: hmo }).click();
}

/** Someone who picked an HMO on an earlier visit and allows their location. */
export async function comeBack(page: Page, at = PASIG, hmo = "maxicare") {
  await allowLocation(page, at);
  await page.addInitScript((id) => {
    localStorage.setItem("hmo", id);
  }, hmo);
  await page.goto("/");
}

export const useMyLocation = (page: Page) =>
  page.getByRole("button", { name: "Use my location" }).click();

export const near = (page: Page, place: string) =>
  page.getByRole("heading", { name: `Near ${place}`, exact: true });

export const startTitle = (page: Page) =>
  page.getByRole("heading", { name: "Find the nearest hospital that lists your HMO" });

/** Every address the page asks for or shows, to prove what is never in one. */
export function watchAddresses(page: Page) {
  const seen: string[] = [];
  page.on("request", (request) => seen.push(request.url()));
  page.on("framenavigated", (frame) => seen.push(frame.url()));
  return async () => [
    ...seen,
    page.url(),
    ...(await page
      .locator("a[href]")
      .evaluateAll((all) =>
        all.flatMap((one) => (one instanceof HTMLAnchorElement ? one.href : [])),
      )),
  ];
}

/** No accessibility failures, and nothing wider than the screen. */
export async function expectSound(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

export async function expectNothingCutOff(page: Page) {
  const cutOff = await page
    .locator(
      ".act:visible, .pick:visible, .asked:visible, .sheet button:visible, .sheet select:visible",
    )
    .evaluateAll((all) =>
      all.filter((one) => one.scrollWidth > one.clientWidth).map(({ textContent }) => textContent),
    );
  expect(cutOff).toEqual([]);
}
