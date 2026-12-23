import { expect, test, type Page } from "@playwright/test";
import {
  allowLocation,
  chooseHmo,
  expectSound,
  near,
  PASIG,
  startTitle,
  useMyLocation,
  watchAddresses,
} from "./page.ts";

const BAGUIO = { latitude: 16.4124, longitude: 120.593 };
const hmoSheet = (page: Page) => page.getByRole("dialog", { name: "Which HMO?" });
const placeSheet = (page: Page) => page.getByRole("dialog", { name: "Where are you?" });
const others = (page: Page) => page.getByRole("combobox", { name: "Other HMO" });
const myHmo = (page: Page, answer: string) =>
  page.getByRole("button", { name: `My HMO ${answer}`, exact: true });

/** Someone who picked an HMO on an earlier visit and allows their location. */
async function comeBack(page: Page, at = PASIG, hmo = "maxicare") {
  await allowLocation(page, at);
  await page.addInitScript((id) => {
    localStorage.setItem("hmo", id);
  }, hmo);
  await page.goto("/");
}

test("a new visitor gets Directions in 4 taps", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.goto("/");
  await expect(myHmo(page, "Choose")).toBeVisible();
  await expectSound(page);
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await expect(hmoSheet(page).getByRole("heading")).toBeFocused();
  await expectSound(page);
  await hmoSheet(page).getByRole("button", { name: "Maxicare" }).click();
  await useMyLocation(page);
  await expect(near(page, "you")).toBeFocused();
  const rows = page.locator("#places > li");
  const count = await rows.count();
  await expect(rows.getByText(/^Checked \d+ [A-Z][a-z]+( \d{4})?$/)).toHaveCount(count);
  await expect(rows.getByRole("link", { name: /^Directions to / })).toHaveCount(count);
  await expect(page.getByText("If a life is at risk, go to the nearest ER first.")).toBeVisible();
});

test("a returning visitor sees the matches without a tap", async ({ page }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  // A person taps somewhere before going back. Without that, browsers may skip the start.
  await page.getByRole("button", { name: "Maxicare near my location Change" }).click();
  await expect(myHmo(page, "Maxicare")).toBeVisible();
  await expect(page.getByRole("button", { name: "My place My location" })).toBeVisible();
  // Going back was a choice, so a refresh does not undo it.
  await page.reload();
  await expect(myHmo(page, "Maxicare")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(startTitle(page)).toBeVisible();

  await myHmo(page, "Maxicare").click();
  await hmoSheet(page).getByRole("button", { name: "Etiqa" }).click();
  await expect(page.getByRole("button", { name: "Etiqa near my location Change" })).toBeVisible();
  await expect(near(page, "you")).toBeVisible();
});

test("a returning visitor who has not allowed their location starts at the form", async ({
  page,
}) => {
  await chooseHmo(page, "PhilCare");
  await page.goto("/");
  await expect(myHmo(page, "PhilCare")).toBeVisible();
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await expect(placeSheet(page)).toBeVisible();
});

test("says so when no place near lists the HMO, and shows the nearest", async ({ page }) => {
  await comeBack(page, BAGUIO, "valucare");
  await expect(
    page.getByRole("heading", { name: "No ValuCare hospital confirmed near you yet" }),
  ).toBeFocused();
  await expect(
    page.getByText("These are the nearest. Call and ask before you go.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /^Directions to / })).toHaveCount(20);
  await expect(page.locator("#places")).not.toContainText(/checked|confirmed|accept|refuse/i);
  await expectSound(page);
});

test("works by keyboard, and passing an HMO by does not pick it", async ({ page }) => {
  await page.goto("/");
  await myHmo(page, "Choose").focus();
  await page.keyboard.press("Enter");
  await expect(hmoSheet(page).getByRole("heading")).toBeFocused();
  await others(page).focus();
  // What arrow keys do on a closed list differs by computer, so the browser's part is played here.
  await page.keyboard.press("Shift");
  await others(page).evaluate((list: HTMLSelectElement) => {
    list.value = "avega";
    list.dispatchEvent(new Event("change"));
  });
  await expect(hmoSheet(page)).toBeVisible();
  await expectSound(page);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Use Avega" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(placeSheet(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(placeSheet(page)).toBeHidden();
  await expect(myHmo(page, "Avega")).toBeFocused();
});

test("an HMO from the list of others is one tap", async ({ page }) => {
  await page.goto("/");
  await myHmo(page, "Choose").click();
  await others(page).selectOption("Pacific Cross");
  await expect(placeSheet(page)).toBeVisible();
  await placeSheet(page).getByRole("button", { name: "Close" }).click();
  await expect(myHmo(page, "Pacific Cross")).toBeVisible();
});

test("a tap beside the sheet closes it, and a tap between two buttons does not", async ({
  page,
}) => {
  await page.goto("/");
  await myHmo(page, "Choose").click();
  const box = await hmoSheet(page).boundingBox();
  if (!box) throw new Error("The sheet has no size.");
  await page.mouse.click(box.x + 6, box.y + box.height / 2);
  await expect(hmoSheet(page)).toBeVisible();
  await page.mouse.click(box.x + box.width / 2, box.y - 6);
  await expect(hmoSheet(page)).toBeHidden();
  await expect(startTitle(page)).toBeVisible();
});

for (const saved of ["", "gone-hmo", '{"id":"maxicare"}', "__proto__"])
  test(`asks again when the saved HMO is "${saved}"`, async ({ page }) => {
    await comeBack(page, PASIG, saved);
    await expect(myHmo(page, "Choose")).toBeVisible();
    await page.waitForTimeout(300);
    await expect(startTitle(page)).toBeVisible();
  });

test("starts over from a step that an older version left behind", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    history.replaceState({ step: "near", spot: null }, "");
  });
  await page.reload();
  await expect(myHmo(page, "Choose")).toBeVisible();
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await expect(hmoSheet(page)).toBeVisible();
});

test("works with storage blocked, and a refresh keeps the answers", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
  });
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(near(page, "you")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Maxicare near my location Change" }),
  ).toBeVisible();
  await expect(near(page, "you")).toBeVisible();
});

test("the HMO is never in an address or the console", async ({ page }) => {
  const said: string[] = [];
  page.on("console", (message) => said.push(message.text()));
  const addresses = watchAddresses(page);
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  expect([...(await addresses()), ...said].filter((one) => /maxicare/i.test(one))).toEqual([]);
});
