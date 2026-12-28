import { expect, test, type Page } from "@playwright/test";
import {
  comeBack,
  expectNothingCutOff,
  expectSound,
  near,
  readTheForm,
  useOwnNetwork,
  watchAddresses,
} from "./page.ts";

test.beforeEach(useOwnNetwork);

const place = (page: Page) => page.getByRole("button", { name: /^Hospital / });
const send = (page: Page) => page.getByRole("button", { name: "Send update" });
const title = (page: Page) => page.getByRole("heading", { name: "Suggest an update" });
const thanks = (page: Page) =>
  page.getByRole("heading", { name: "Thank you. We have your update." });
const said = (page: Page) => page.locator("#form-problem");

async function chooseHospital(page: Page, name = "The Medical City") {
  await place(page).click();
  await page.getByRole("textbox", { name: "Its name" }).fill(name);
  await page.locator("#spots button").first().click();
  await expect(place(page)).toContainText(name);
}

async function fillIn(page: Page) {
  await page.goto("/report/");
  await chooseHospital(page);
  await page.getByLabel("HMO", { exact: true }).selectOption("PhilCare");
  await page.getByLabel("No", { exact: true }).check();
  await page.getByLabel("I called the hospital").check();
  await page.getByLabel(/^Link to a page/).fill("www.example.com/hmos");
  await readTheForm(page);
}

async function expectFilledIn(page: Page) {
  await expect(place(page)).toContainText("The Medical City");
  await expect(page.getByLabel("HMO", { exact: true })).toHaveValue("philcare");
  await expect(page.getByLabel("No", { exact: true })).toBeChecked();
  await expect(page.getByLabel("I called the hospital")).toBeChecked();
  await expect(page.getByLabel(/^Link to a page/)).toHaveValue("www.example.com/hmos");
}

test("from a result, a report takes a few keys, and is not in any address", async ({ page }) => {
  const addresses = watchAddresses(page);
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  const card = page.locator("#places > li").nth(1);
  const name = await card.getByRole("heading").innerText();
  await card.getByRole("link", { name: `Suggest an update for ${name}` }).press("Enter");
  await expect(place(page)).toContainText(name);
  await expect(page.getByLabel("HMO", { exact: true })).toHaveValue("maxicare");
  await place(page).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Yes", { exact: true })).toBeChecked();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(page.getByLabel("I was told at the hospital")).toBeChecked();
  await expectSound(page);
  await readTheForm(page);
  await page.keyboard.press("Enter");
  await expect(thanks(page)).toBeFocused();
  await expect(title(page)).toBeVisible();
  await expect(page.getByText(`Maxicare at ${name}`)).toBeVisible();
  await expect(page.getByText("A person checks it before anything changes")).toBeVisible();
  await expectSound(page);
  expect(
    (await addresses()).filter((one) => /maxicare|told|\?/i.test(new URL(one).search)),
  ).toEqual([]);

  // The next HMO at the same desk.
  await page.getByRole("button", { name: "Update another HMO" }).click();
  await expect(page.getByLabel("HMO", { exact: true })).toBeFocused();
  await expect(page.getByLabel("HMO", { exact: true })).toHaveValue("");
  await expect(place(page)).toContainText(name);
  await expect(page.getByLabel("I was told at the hospital")).toBeChecked();
});

test("opening the form is counted once for each visit, with nothing but that word", async ({
  page,
}) => {
  const opened = (request: { url(): string }) => request.url().endsWith("/api/opened");
  const bodies: (string | null)[] = [];
  page.on("request", (request) => {
    if (opened(request)) bodies.push(request.postData());
  });
  const counted = page.waitForResponse(opened);
  await page.goto("/report/");
  expect((await counted).status()).toBe(204);
  await expect(place(page)).toBeVisible();
  // Not for a refresh, nor for Back, which are the same visit.
  await page.reload();
  await expect(place(page)).toBeVisible();
  await page.goto("/about/");
  await page.goBack();
  await expect(place(page)).toBeVisible();
  await page.waitForTimeout(300);
  expect(bodies).toEqual(['"opened"']);
  // Another visit is another one.
  await page.goto("/report/");
  await expect.poll(() => bodies.length).toBe(2);
});

test("the form works when counting does not", async ({ page }) => {
  await page.route("**/api/opened", (route) => route.abort());
  await fillIn(page);
  await send(page).click();
  await expect(thanks(page)).toBeFocused();
});

test("from the footer, the form is empty and only finds our hospitals", async ({ page }) => {
  await comeBack(page);
  await page.locator("#places [data-report]").first().click();
  await expect(place(page)).not.toContainText("Choose");
  await page.locator("footer").getByRole("link", { name: "Suggest an update" }).click();
  await expect(place(page)).toContainText("Choose");
  await place(page).click();
  const sheet = page.getByRole("dialog", { name: "Which hospital?" });
  await expectSound(page);
  await sheet.getByRole("textbox").fill("Makati");
  await expect(sheet.locator("#spots button").first()).toBeVisible();
  await expect(sheet.locator("#spots [data-pin]")).toHaveCount(0);
  await sheet.getByRole("textbox").fill("zzqqxx");
  await expect(sheet.getByRole("status")).toContainText("No hospital found.");
  await expect(sheet.getByRole("link", { name: "support@tarcare.com" })).toBeVisible();
  await expectSound(page);
  await page.keyboard.press("Escape");
  await expect(place(page)).toBeFocused();
});

test("says beside each field what is wrong, and goes to the first", async ({ page }) => {
  await page.goto("/report/");
  await page.getByLabel(/^Link to a page/).fill("javascript:alert(1)");
  await page.getByLabel("When?").fill("2020-01-01");
  await send(page).click();
  await expect(place(page)).toBeFocused();
  await expect(place(page)).toHaveAccessibleDescription("Choose a hospital from our list.");
  await expect(page.locator(".problem:not(:empty)")).toHaveCount(6);
  await expect(page.getByLabel(/^Link to a page/)).toHaveAccessibleDescription(/does not work/);
  await expectSound(page);
  await chooseHospital(page);
  await page.getByLabel("HMO", { exact: true }).selectOption("Avega");
  await send(page).click();
  await expect(page.getByLabel("Yes", { exact: true })).toBeFocused();
  await expect(page.locator(".problem:not(:empty)")).toHaveCount(4);
});

test("shows what the server says is wrong", async ({ page }) => {
  await fillIn(page);
  // As when a hospital left our list while the form was open.
  await page.route("**/api/report", async (route) => {
    const sent = route.request().postDataJSON() as object;
    await route.continue({ postData: JSON.stringify({ ...sent, place: 999_999 }) });
  });
  await send(page).click();
  await expect(place(page)).toHaveAccessibleDescription("Choose a hospital from our list.");
  await expectFilledIn(page);
});

test("loses nothing on an error, a slow signal, no signal or a refresh", async ({ page }) => {
  await fillIn(page);
  await page.route("**/api/report", (route) => route.fulfill({ status: 500, body: "Down" }));
  await send(page).click();
  await expect(said(page)).toContainText(
    "The problem is ours. Try again, or write to support@tarcare.com. What",
  );
  await expect(said(page).getByRole("link", { name: "support@tarcare.com" })).toHaveAttribute(
    "href",
    "mailto:support@tarcare.com",
  );
  await expectFilledIn(page);

  await page.unroute("**/api/report");
  await page.route("**/api/report", (route) => route.abort());
  await send(page).click();
  await expect(said(page)).toContainText("No connection. Check your signal, then try again.");
  await expect(said(page)).toContainText("What you filled in is still here.");
  await expectFilledIn(page);

  // At once, before a pause in the typing.
  await page.getByLabel(/^Link to a page/).fill("");
  await page.getByLabel(/^Link to a page/).fill("www.example.com/hmos");
  await page.reload();
  await expectFilledIn(page);

  await page.unroute("**/api/report");
  let asked = 0;
  await page.route("**/api/report", () => void (asked += 1));
  await send(page).click();
  await page.getByRole("button", { name: "Sending" }).click();
  await expect(said(page)).toHaveText("Still sending. Your signal may be slow.", {
    timeout: 7_000,
  });
  expect(asked).toBe(1);
  await expectFilledIn(page);
});

test("too many reports are stopped with a clear message, and the nearest ER is not", async ({
  page,
}) => {
  await fillIn(page);
  // The count restarts with each minute of the clock, on every computer. Eleven requests that cross
  // that moment would leave room for the one that follows.
  const left = 60_000 - (Date.now() % 60_000);
  if (left < 10_000) await page.waitForTimeout(left + 100);
  for (let i = 0; i < 11; i += 1) await page.request.post("/api/report", { data: {} });
  await send(page).click();
  await expect(said(page)).toContainText("We get too many requests right now. Wait a minute");
  await expectFilledIn(page);
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
});

test("a busy network gets a clear message, and a way to Google Maps", async ({ page }) => {
  await page.route("**/api/nearby", (route) => route.fulfill({ status: 429, json: {} }));
  await comeBack(page);
  await expect(page.getByRole("heading", { name: "Too busy right now" })).toBeFocused();
  await expect(page.getByText("Wait a minute, then try again")).toBeVisible();
  await expect(page.getByRole("link", { name: "Search Google Maps" })).toBeVisible();
});

test("loads nothing from another site, and says so in its policy", async ({ page }) => {
  const addresses: string[] = [];
  page.on("request", (request) => addresses.push(new URL(request.url()).origin));
  const response = await page.goto("/report/");
  const policy = response?.headers()["content-security-policy"];
  expect(policy).toBe((await page.request.get("/")).headers()["content-security-policy"]);
  expect(policy).not.toContain("challenges.cloudflare.com");
  expect(new Set(addresses)).toEqual(new Set([new URL(page.url()).origin]));
});

test("fits large text on a small screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await fillIn(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await expectSound(page);
  await expectNothingCutOff(page);
  await place(page).click();
  await expect(page.getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
  await expectNothingCutOff(page);
});

test("a report that is sent does not come back after a refresh", async ({ page }) => {
  await fillIn(page);
  // The last answer changes just before Send, so its save is still waiting.
  await page.getByLabel("Yes", { exact: true }).check();
  await send(page).click();
  await expect(thanks(page)).toBeFocused();
  await page.waitForTimeout(700);
  await page.reload();
  await expect(place(page)).toContainText("Choose");
  await expect(page.getByLabel("Yes", { exact: true })).not.toBeChecked();
});

test("an answer that comes while the hospital sheet is open closes it", async ({ page }) => {
  await fillIn(page);
  let answer = () => {};
  const waiting = new Promise<void>((done) => (answer = done));
  await page.route("**/api/report", async (route) => {
    await waiting;
    await route.fulfill({ json: { sent: true } });
  });
  await send(page).click();
  await chooseHospital(page, "Makati Medical Center");
  await place(page).click();
  const sheet = page.getByRole("dialog", { name: "Which hospital?" });
  await expect(sheet).toBeVisible();
  answer();
  await expect(thanks(page)).toBeFocused();
  await expect(sheet).toBeHidden();
  // What was sent, and not what was chosen later.
  await expect(page.getByText("PhilCare at The Medical City")).toBeVisible();
  await page.waitForFunction(() => history.state === null);
  await page.reload();
  await expect(place(page)).toContainText("Choose");
});

test("what is answered before the script is there stays", async ({ page }) => {
  // As someone who comes from a card.
  await page.addInitScript(() => {
    const hospital = { place: 1, name: "Some Hospital", area: "" };
    sessionStorage.setItem("report", JSON.stringify({ hospital, fields: { hmo: "maxicare" } }));
  });
  let load = () => {};
  const waiting = new Promise<void>((done) => (load = done));
  await page.route(/report\.astro.*\.js$/, async (route) => {
    await waiting;
    await route.continue();
  });
  await page.goto("/report/#from-card", { waitUntil: "commit" });
  const yesterday = new Date(Date.now() - 24 * 60 * 60_000).toISOString().slice(0, 10);
  await page.getByLabel("When?").fill(yesterday);
  await page.getByLabel("HMO", { exact: true }).selectOption("PhilCare");
  await expect(place(page)).toContainText("Choose");
  load();
  await expect(place(page)).toContainText("Some Hospital");
  await expect(page.getByLabel("When?")).toHaveValue(yesterday);
  await expect(page.getByLabel("HMO", { exact: true })).toHaveValue("philcare");
});

test("a form left open past midnight in Manila takes the new day", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-22T15:58:00Z") });
  await page.goto("/report/");
  const day = page.getByLabel("When?");
  await expect(day).toHaveValue("2026-12-22");
  await expect(day).toHaveAttribute("max", "2026-12-22");
  await page.clock.fastForward("05:00");
  await day.focus();
  await expect(day).toHaveAttribute("max", "2026-12-23");
  await expect(day).toHaveValue("2026-12-22");
});

test("Back closes the hospital sheet and stays on the form", async ({ page }) => {
  await comeBack(page);
  await page.locator("#places [data-report]").first().click();
  await expect(place(page)).not.toContainText("Choose");
  await page.getByLabel("I called the hospital").check();
  await place(page).click();
  const sheet = page.getByRole("dialog", { name: "Which hospital?" });
  await expect(sheet).toBeVisible();
  await page.reload();
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page.getByLabel("I called the hospital")).toBeChecked();
  await chooseHospital(page);
  await expect(sheet).toBeHidden();
  // The sheet leaves no step behind, and the new hospital is the one that is kept.
  await page.reload();
  await expect(place(page)).toContainText("The Medical City");
  await page.goBack();
  await expect(near(page, "you")).toBeVisible();
});

test("a card opened in a new tab leaves nothing for the next form", async ({ page }) => {
  await comeBack(page);
  const card = page.locator("#places [data-report]").first();
  const opened = page.context().waitForEvent("page");
  await card.click({ modifiers: ["ControlOrMeta"] });
  await expect(place(await opened)).toContainText("Choose");
  await page.locator("footer").getByRole("link", { name: "Suggest an update" }).click();
  await expect(place(page)).toContainText("Choose");
  // Nor does one that was left behind in another way.
  await page.evaluate(() => {
    const hospital = { place: 1, name: "Old Hospital", area: "" };
    sessionStorage.setItem("report", JSON.stringify({ hospital, fields: {} }));
  });
  await page.goto("/");
  await page.locator("footer").getByRole("link", { name: "Suggest an update" }).click();
  await expect(place(page)).toContainText("Choose");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("says what to do instead", async ({ page }) => {
    await page.goto("/report/");
    await expect(title(page)).toBeVisible();
    await expect(
      page.locator("noscript p", { hasText: "This form needs JavaScript." }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "support@tarcare.com" })).toBeVisible();
    await expect(page.locator("#report")).toBeHidden();
  });
});
