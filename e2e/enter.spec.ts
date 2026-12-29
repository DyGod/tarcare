import { expect, test } from "@playwright/test";
import { box, expectSound, openSheet, spots, type, useOwnNetwork } from "./page.ts";

test.beforeEach(useOwnNetwork);

test("Enter goes to the list and chooses nothing, and the start then says which San Juan it is", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "My place" }).click();
  await box(page).fill("san juan");
  await expect(spots(page).nth(2)).toContainText("La Union");
  await page.keyboard.press("Enter");
  await expect(spots(page).first()).toBeFocused();
  await expect(page.locator("#where")).toBeVisible();
  await spots(page).filter({ hasText: "La Union" }).first().press("Enter");
  const place = page.locator("#my-place");
  await expect(place).toContainText("San Juan, La Union");
  await page.reload();
  await expect(place).toContainText("San Juan, La Union");
  await expectSound(page);
});

test("Enter that is held down does not choose from the list either", async ({ page }) => {
  await type(page, "san juan");
  await expect(spots(page).first()).toBeVisible();
  for (let i = 0; i < 4; i++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(spots(page).first()).toBeFocused();
});

test("Enter goes to the list also when only one place fits", async ({ page }) => {
  await type(page, "luneta");
  await expect(page.locator("#where").getByRole("status")).toHaveText("1 place found");
  await page.keyboard.press("Enter");
  await expect(spots(page)).toBeFocused();
});

test("the search key of a phone works while its keyboard still holds the last word open", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Only Chrome lets a test write as such a keyboard does.");
  await openSheet(page);
  await box(page).focus();
  const keyboard = await page.context().newCDPSession(page);
  await keyboard.send("Input.imeSetComposition", {
    text: "cubao",
    selectionStart: 5,
    selectionEnd: 5,
  });
  await expect(spots(page).first()).toContainText("Cubao");
  await page.keyboard.press("Enter");
  await expect(spots(page).first()).toBeFocused();
});
