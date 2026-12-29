import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  allowLocation,
  chooseHmo,
  comeBack,
  comeToStart,
  expectSound,
  near,
  PASIG,
  showHospitals,
  startTitle,
  useMyLocation,
  watchRequests,
  useOwnNetwork,
} from "./page.ts";

test.beforeEach(useOwnNetwork);

const BAGUIO = { latitude: 16.4124, longitude: 120.593 };
const hmoSheet = (page: Page) => page.getByRole("dialog", { name: "Which HMO?" });
const placeSheet = (page: Page) => page.getByRole("dialog", { name: "Where are you?" });
const others = (page: Page) => page.getByRole("combobox", { name: "Other HMO" });
const myHmo = (page: Page, answer: string) =>
  page.getByRole("button", { name: `My HMO ${answer}`, exact: true });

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
  await expect(rows.getByTitle(/^Checked \d+ [A-Z][a-z]+( \d{4})?$/)).toHaveCount(count);
  await expect(rows.getByRole("link", { name: /^Directions to / })).toHaveCount(count);
  await expect(page.getByText("If a life is at risk, go to the nearest ER first.")).toBeVisible();
  await expect(page.getByText("Other hospitals may list your HMO too.")).toBeVisible();
});

test("a returning visitor finds the start filled in, and sees the matches after a tap", async ({
  page,
}) => {
  await comeToStart(page);
  await expect(myHmo(page, "Maxicare")).toBeVisible();
  await expect(page.getByRole("button", { name: "My place My location" })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(startTitle(page)).toBeVisible();
  await showHospitals(page);
  await expect(near(page, "you")).toBeVisible();
  // A person taps somewhere before going back. Without that, browsers may skip the start.
  await page.getByRole("button", { name: "Maxicare near my location Change HMO or place" }).click();
  await expect(myHmo(page, "Maxicare")).toBeVisible();
  await expect(page.getByRole("button", { name: "My place My location" })).toBeVisible();
  // Going back was a choice, so a refresh does not undo it.
  await page.reload();
  await expect(myHmo(page, "Maxicare")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(startTitle(page)).toBeVisible();

  await myHmo(page, "Maxicare").click();
  await hmoSheet(page).getByRole("button", { name: "Etiqa" }).click();
  await expect(myHmo(page, "Etiqa")).toBeVisible();
  await expect(hmoSheet(page)).toBeHidden();
  await page.waitForTimeout(300);
  await expect(startTitle(page)).toBeVisible();
  await showHospitals(page);
  await expect(
    page.getByRole("button", { name: "Etiqa near my location Change HMO or place" }),
  ).toBeVisible();
  await expect(near(page, "you")).toBeVisible();
});

test("Forward to a sheet that filled in the start does not bring the old answer back", async ({
  page,
}) => {
  await comeToStart(page);
  await myHmo(page, "Maxicare").click();
  await hmoSheet(page).getByRole("button", { name: "Etiqa" }).click();
  await expect(myHmo(page, "Etiqa")).toBeVisible();
  await page.goForward();
  await expect(hmoSheet(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(hmoSheet(page)).toBeHidden();
  await expect(myHmo(page, "Etiqa")).toBeVisible();
});

test("a late answer for one HMO never shows under another", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/api/nearby", async (route) => {
    if (route.request().postData()?.includes("maxicare")) await held;
    await route.continue();
  });
  const first = page.waitForRequest("**/api/nearby");
  await comeBack(page);
  await first;
  await page.getByRole("button", { name: "Maxicare near my location Change HMO or place" }).click();
  await myHmo(page, "Maxicare").click();
  await hmoSheet(page).getByRole("button", { name: "Etiqa" }).click();
  await showHospitals(page);
  await expect(near(page, "you")).toBeVisible();
  const shown = await page.locator("#places").innerText();
  const late = page.waitForResponse("**/api/nearby");
  release();
  await (await late).finished();
  await page.waitForTimeout(100);
  expect(await page.locator("#places").innerText()).toBe(shown);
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
  // It would say that the ones shown list it.
  await expect(page.getByText("Other hospitals may list your HMO too.")).toBeHidden();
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
  await expect(page.locator(".settling")).toHaveCount(0);
  const box = await hmoSheet(page).boundingBox();
  if (!box) throw new Error("The sheet has no size.");
  await page.mouse.click(box.x + 6, box.y + box.height / 2);
  await expect(hmoSheet(page)).toBeVisible();
  await page.mouse.click(box.x + box.width / 2, box.y - 6);
  await expect(hmoSheet(page)).toBeHidden();
  await expect(startTitle(page)).toBeVisible();
});

test("selecting what was typed does not close the sheet", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "My place Choose" }).click();
  await expect(page.locator(".settling")).toHaveCount(0);
  const input = placeSheet(page).getByRole("textbox");
  await input.fill("Pasig");
  const box = await input.boundingBox();
  if (!box) throw new Error("The text box has no size.");
  await page.mouse.move(box.x + 60, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(2, box.y + box.height / 2, { steps: 3 });
  await page.mouse.up();
  // Closing goes one step back, which takes a moment.
  await page.waitForTimeout(300);
  await expect(input).toHaveValue("Pasig");
  await expect(placeSheet(page)).toBeVisible();
});

for (const gap of [150, 300])
  test(`a double tap ${gap} ms apart chooses nothing on what just opened`, async ({ page }) => {
    await allowLocation(page, PASIG);
    let opened = 0;
    page.context().on("page", () => (opened += 1));
    const doubleTap = async (target: Locator) => {
      // Waits until the target takes a tap, as a person would.
      await target.click({ trial: true });
      const box = await target.boundingBox();
      if (!box) throw new Error("There is nothing to tap.");
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.click(x, y);
      await page.waitForTimeout(gap);
      await page.mouse.click(x, y);
      await page.waitForTimeout(600);
    };
    const saved = () => page.evaluate(() => localStorage.getItem("hmo"));

    for (const start of [
      page.getByRole("button", { name: "Show hospitals" }),
      myHmo(page, "Choose"),
    ]) {
      await page.goto("/");
      await doubleTap(start);
      await expect(hmoSheet(page)).toBeVisible();
      expect(await saved()).toBeNull();
    }
    await doubleTap(hmoSheet(page).getByRole("button", { name: "PhilCare" }));
    await expect(placeSheet(page)).toBeVisible();
    expect(await saved()).toBe("philcare");
    await doubleTap(placeSheet(page).getByRole("button", { name: "Use my location" }));
    await expect(startTitle(page)).toBeVisible();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await doubleTap(page.getByRole("button", { name: "Show hospitals" }));
    await expect(near(page, "you")).toBeFocused();
    await doubleTap(page.getByRole("button", { name: /Change HMO or place$/ }));
    await expect(startTitle(page)).toBeVisible();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    // Both answers are there, so the button under the sheet would show the hospitals.
    const go = page.getByRole("button", { name: "Show hospitals" });
    await go.click({ trial: true });
    const under = await go.boundingBox();
    if (!under) throw new Error("The button has no size.");
    // On a phone the sheet covers all of it but the edge.
    const [x, y] = [under.x + under.width - 4, under.y + under.height / 2];
    await page.getByRole("button", { name: "My place My location" }).click();
    await expect(page.locator(".settling")).toHaveCount(0);
    await page.mouse.click(x, y);
    await page.waitForTimeout(gap);
    await page.mouse.click(x, y);
    await page.waitForTimeout(600);
    await expect(startTitle(page)).toBeVisible();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    expect(opened).toBe(0);
  });

test("the keyboard does not wait for a sheet to settle", async ({ page }) => {
  await page.goto("/");
  await myHmo(page, "Choose").press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(placeSheet(page)).toBeVisible({ timeout: 400 });
});

for (const saved of ["", "gone-hmo", '{"id":"maxicare"}', "__proto__"])
  test(`asks again when the saved HMO is "${saved}"`, async ({ page }) => {
    await comeToStart(page, PASIG, saved);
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
    page.getByRole("button", { name: "Maxicare near my location Change HMO or place" }),
  ).toBeVisible();
  await expect(near(page, "you")).toBeVisible();
});

test("the HMO is in the address of the page, and never in that of a request or the console", async ({
  page,
}) => {
  const said: string[] = [];
  page.on("console", (message) => said.push(message.text()));
  const requests = watchRequests(page);
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await expect(page).toHaveURL("/#hmo=maxicare&near=here");
  expect([...requests, ...said].filter((one) => /maxicare/i.test(one))).toEqual([]);
});

test("large text on a small screen breaks no HMO name and hides no way to change it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await comeBack(page, PASIG, "hmi");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await expect(page.locator(".change .icon")).toBeVisible();
  const linesOf = (name: Locator) =>
    name.evaluate((one) => {
      const text = one.firstChild;
      if (!text) throw new Error("There is no name.");
      const word = document.createRange();
      word.setStart(text, "Health ".length);
      word.setEnd(text, "Health Maintenance,".length);
      return word.getClientRects().length;
    });
  expect(await linesOf(page.locator("#asked-hmo"))).toBe(1);
  await page.locator("#asked").click();
  expect(await linesOf(page.locator("#my-hmo b"))).toBe(1);
  await expectSound(page);
});

test("someone without an HMO gets every hospital near them, and it stays their choice", async ({
  page,
}) => {
  const asked: unknown[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/nearby")) asked.push(request.postDataJSON());
  });
  await allowLocation(page, PASIG);
  await page.goto("/");
  await showHospitals(page);
  await hmoSheet(page).getByRole("button", { name: "No HMO" }).click();
  await useMyLocation(page);
  await expect(near(page, "you")).toBeFocused();
  await expect(page).toHaveURL("/#hmo=none&near=here");
  expect(asked).toHaveLength(1);
  expect(asked[0]).not.toHaveProperty("hmo");
  const rows = page.locator("#places > li");
  await expect(rows).toHaveCount(20);
  await expect(rows.getByText("Nearest ER", { exact: true }).filter({ visible: true })).toHaveCount(
    1,
  );
  // Nothing is said about an HMO that nobody asked for.
  await expect(rows.locator("[data-checked]")).toHaveCount(0);
  await expect(page.getByText("Other hospitals may list your HMO too.")).toBeHidden();
  await expect(page.getByRole("heading", { name: /confirmed near/ })).toHaveCount(0);
  await expectSound(page);
  await page.reload();
  await expect(near(page, "you")).toBeVisible();
  await page
    .getByRole("button", { name: "All hospitals near my location Change HMO or place" })
    .click();
  await expect(myHmo(page, "No HMO")).toBeVisible();
  await page.goto("/?again");
  await expect(myHmo(page, "No HMO")).toBeVisible();
  await showHospitals(page);
  await rows
    .first()
    .getByRole("link", { name: /^Suggest an update for / })
    .click();
  await expect(page.getByRole("button", { name: /^Hospital / })).not.toContainText("Choose");
  await expect(page.getByRole("combobox", { name: "HMO", exact: true })).toHaveValue("");
});

test("a link for all hospitals does not take the place of an HMO", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.addInitScript(() => {
    localStorage.setItem("hmo", "maxicare");
  });
  await page.goto("/#hmo=none&near=pasig");
  await expect(near(page, "Pasig")).toBeVisible();
  await expect(page.getByText("This link is for all hospitals")).toBeVisible();
  await page.getByRole("button", { name: "Use Maxicare" }).click();
  await expect(page).toHaveURL("/#hmo=maxicare&near=pasig");
});
