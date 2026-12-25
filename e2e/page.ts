import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// Pasig City Hall
export const PASIG = { latitude: 14.5605, longitude: 121.0765 };

export async function allowLocation(
  page: Page,
  geolocation: { latitude: number; longitude: number },
) {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation(geolocation);
}

export const useMyLocation = (page: Page) =>
  page.getByRole("button", { name: "Use my location" }).click();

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
    .locator(".act:visible, .move:visible, #spots button:visible")
    .evaluateAll((all) =>
      all.filter((one) => one.scrollWidth > one.clientWidth).map(({ textContent }) => textContent),
    );
  expect(cutOff).toEqual([]);
}
