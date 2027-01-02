import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  allowLocation,
  chooseHmo,
  comeBack,
  countLocating,
  ER_PAGES,
  erTitle,
  expectNothingCutOff,
  expectSound,
  mainHeading,
  near,
  neverLocate,
  PASIG,
  PASIG_ER,
  refuseLocation,
  startTitle,
  useMyLocation,
  watchAddresses,
  useOwnNetwork,
} from "./page.ts";

test.beforeEach(useOwnNetwork);

const RISK = "If a life is at risk, go to the nearest ER first.";
const BAGUIO = { latitude: 16.4124, longitude: 120.593 };
// An island with no hospital of any kind within 50 km.
const BALABAC = { latitude: 7.987, longitude: 117.064 };
// An island with one infirmary.
const CUYO = { latitude: 10.85, longitude: 121.01 };
const HONG_KONG = { latitude: 22.3, longitude: 114.17 };
const pin = (page: Page) => page.locator("#risk");
const rows = (page: Page) => page.locator("#places > li");
const erButton = (page: Page) => page.getByRole("button", { name: "Nearest ER now" });
const marks = (page: Page) => rows(page).getByText("Nearest ER", { exact: true });

// One place says it, with nothing hidden.
const expectOneRiskLine = (page: Page) =>
  expect(page.getByText(/life is at risk/).filter({ visible: true })).toHaveCount(1);

const MISSING = "Some hospitals are still missing from our list.";
const closer = (page: Page) => page.locator("#closer");

// The part of the screen a person sees without scrolling holds all of it.
async function expectOnFirstScreen(page: Page, ...targets: Locator[]) {
  for (const target of targets) await expect(target).toBeInViewport({ ratio: 1 });
}

async function expectOnlyTheEr(page: Page, name: string, place = "you") {
  await expect(near(page, place)).toBeFocused();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).getByRole("heading", { name })).toBeVisible();
  await expect(marks(page)).toBeVisible();
  await expect(page.getByRole("link", { name: `Directions to ${name}` })).toHaveCount(1);
  await expect(page.getByText(MISSING)).toBeVisible();
  await expectOneRiskLine(page);
}

test("pins the nearest ER when it is closer than the first match", async ({ page }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeFocused();
  // A computer may have nothing to call with, so there the number can be read.
  const isWide = (page.viewportSize()?.width ?? 0) >= 768;
  await expect(near(page, "you")).toHaveAccessibleDescription(
    new RegExp(`^${RISK} ${PASIG_ER}, 1\\.\\d\\skm\\.${isWide ? " \\(02\\) \\d{4} \\d{4}" : ""}$`),
  );
  await expect(pin(page).getByRole("link", { name: `Directions to ${PASIG_ER}` })).toHaveAttribute(
    "href",
    /destination=14\.\d+%2C121\.\d+$/,
  );
  await expect(pin(page).getByRole("link", { name: `Call ${PASIG_ER}` })).toHaveAttribute(
    "href",
    /^tel:\+?\d+$/,
  );
  await expect(rows(page).getByText(PASIG_ER)).toHaveCount(0);
  await expect(marks(page).filter({ visible: true })).toHaveCount(0);
  await expect(page.getByText(MISSING)).toBeVisible();
  await expect(closer(page)).toBeHidden();
  await expectOneRiskLine(page);
  await expectSound(page);
});

test("offers no call to a nearest ER without a phone number", async ({ page }) => {
  await page.route("**/api/nearby", async (route) => {
    const response = await route.fetch();
    const answer = (await response.json()) as { er: object };
    await route.fulfill({ response, json: { ...answer, er: { ...answer.er, phone: null } } });
  });
  await comeBack(page);
  await expect(pin(page).getByRole("link", { name: `Directions to ${PASIG_ER}` })).toBeVisible();
  await expect(pin(page).getByRole("link")).toHaveCount(1);
});

test("marks the nearest ER in the list when it is there, also when nothing is listed", async ({
  page,
}) => {
  await comeBack(page, BAGUIO, "valucare");
  await expect(page.getByRole("heading", { name: /^No ValuCare hospital/ })).toBeVisible();
  await expect(rows(page).first().getByText("Nearest ER", { exact: true })).toBeVisible();
  await expect(marks(page).filter({ visible: true })).toHaveCount(1);
  await expect(pin(page)).toContainText(RISK);
  await expect(pin(page)).toContainText(/Notre Dame De Chartres Hospital, \d+\sm, marked ER/i);
  await expect(pin(page).getByRole("link")).toHaveCount(0);
  await expectSound(page);

  // On the map, the rows have no buttons.
  await page.getByRole("button", { name: "Show map" }).click();
  await expect(pin(page).getByRole("link", { name: /^Directions to Notre Dame/ })).toBeVisible();
  await expect(pin(page).getByRole("link", { name: /^Call Notre Dame/ })).toBeVisible();
  await expect(pin(page).getByText("marked ER")).toBeHidden();
  await page.getByRole("button", { name: "Close map" }).click();
  await expect(pin(page).getByRole("link")).toHaveCount(0);
});

test("keeps the ER's buttons on top when the ER is further down the list", async ({ page }) => {
  // El Nido has an infirmary, and its nearest ER is 42 km away.
  await comeBack(page, { latitude: 11.18, longitude: 119.39 });
  await expect(rows(page).nth(1).getByText("Nearest ER", { exact: true })).toBeVisible();
  await expect(pin(page).getByRole("link", { name: /^Directions to / })).toBeVisible();
  await expect(pin(page)).not.toContainText("marked ER");
  await expect(closer(page)).toBeVisible();
});

test("says that an infirmary is closer when the ER is across the sea", async ({ page }) => {
  await comeBack(page, CUYO);
  const says = /An infirmary is closer: Cuyo District Hospital, 600\sm\. It may not have an ER\./;
  await expect(closer(page)).toContainText(says);
  await expect(
    closer(page).getByRole("link", { name: "Directions to Cuyo District Hospital" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /^No Maxicare hospital/ }),
  ).toHaveAccessibleDescription(says);
  await expectSound(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).getByText("Infirmary", { exact: true })).toBeVisible();
  await expect(pin(page)).toContainText(/, 10\d\.\d\skm\./);
  await expect(pin(page).getByRole("link", { name: /^Directions to / })).toBeVisible();

  await page.getByRole("button", { name: /Change HMO or place$/ }).click();
  await erButton(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(marks(page)).toBeVisible();
  await expect(closer(page)).toContainText(says);
  await expect(closer(page)).not.toContainText("Nearest ER");
  await expect(closer(page).getByRole("link", { name: /^(Directions|Call) / })).toHaveCount(2);
  await expectSound(page);
});

test("finds the ER when nothing is within 50 km", async ({ page }) => {
  await comeBack(page, BALABAC);
  const title = page.getByRole("heading", { name: "Nothing within 50 km" });
  await expect(title).toBeFocused();
  await expect(title).toHaveAccessibleDescription(/nearest ER first\. .+, 73\.\d\skm\./);
  await expect(pin(page).getByRole("link", { name: /^Directions to / })).toBeVisible();
  await expectOneRiskLine(page);
  await expectSound(page);

  await page.getByRole("button", { name: /Change HMO or place$/ }).click();
  await erButton(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(/73\.\d\skm/);
});

test("Nearest ER now takes one tap and no HMO, and does not send one", async ({ page }) => {
  await allowLocation(page, PASIG);
  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/nearby")) sent.push(request.postDataJSON());
  });
  const addresses = watchAddresses(page);
  await page.goto("/");
  await erButton(page).click();
  await expectOnlyTheEr(page, PASIG_ER);
  await expect(rows(page).getByRole("link", { name: /^Call / })).toBeVisible();
  await expect(page.getByText("A plan can still exclude a hospital")).toBeHidden();
  expect(sent).toEqual([{ lat: PASIG.latitude, lon: PASIG.longitude }]);
  expect((await addresses()).filter((one) => /14\.5605|121\.0765/.test(one))).toEqual([]);
  await expectSound(page);

  await page.reload();
  await expectOnlyTheEr(page, PASIG_ER);
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
  await page.goForward();
  await expectOnlyTheEr(page, PASIG_ER);
  await page
    .getByRole("button", { name: "Nearest ER near my location Change place", exact: true })
    .click();
  // The next search is for an HMO again.
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await expect(page.getByRole("dialog", { name: "Which HMO?" })).toBeVisible();
});

test("Nearest ER now, by keyboard and without a location, leads to typing and then the ER", async ({
  page,
}) => {
  await refuseLocation(page);
  await page.goto("/");
  await erButton(page).focus();
  await page.keyboard.press("Enter");
  const input = page.getByRole("textbox", { name: "Type a place" });
  await expect(page.getByText("Location is off. Type a place instead.")).toBeVisible();
  await expect(input).toBeFocused();
  // A refresh here must not turn it into a search for an HMO.
  await page.reload();
  await input.fill("Burnham Park");
  await expect(page.locator("#spots button").first()).toBeVisible();
  await input.press("Enter");
  await page.keyboard.press("Enter");
  await expectOnlyTheEr(page, "Baguio Medical Center", "Burnham Park");
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
});

test("Nearest ER now keeps a place that was typed before", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.goto("/");
  await page.getByRole("button", { name: "My place Choose" }).click();
  await page.getByRole("textbox", { name: "Type a place" }).fill("Baguio");
  await page.locator("#spots button").first().click();
  await page.locator("#which").getByRole("button", { name: "Close" }).click();
  const myPlace = page.getByRole("button", { name: /^My place Baguio/ });
  await expect(myPlace).toBeVisible();
  await erButton(page).click();
  await expectOnlyTheEr(page, PASIG_ER);
  await page.reload();
  await expectOnlyTheEr(page, PASIG_ER);
  await page.goBack();
  await expect(myPlace).toBeVisible();

  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (_, fail) => {
      fail?.({ code: 1, message: "" } as GeolocationPositionError);
    };
  });
  await erButton(page).click();
  await page.locator("#where").getByRole("button", { name: "Close" }).click();
  await expect(myPlace).toBeVisible();
});

test("closing the place sheet forgets that it was for the ER", async ({ page }) => {
  await refuseLocation(page);
  await page.goto("/");
  await erButton(page).click();
  await page.locator("#where").getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await expect(page.getByRole("dialog", { name: "Which HMO?" })).toBeVisible();
});

test("Nearest ER now can be tried again after the signal drops or we fail", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.goto("/");
  await page.route("**/api/nearby", (route) => route.abort());
  await erButton(page).click();
  await expect(page.getByRole("heading", { name: "No connection" })).toBeFocused();
  // Google Maps needs a signal too, so it comes second.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Try again" })).toBeFocused();
  await expect(pin(page)).toBeHidden();
  await page.route("**/api/nearby", (route) => route.fulfill({ status: 500, body: "Down" }));
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeFocused();
  await page.unroute("**/api/nearby");
  await page.getByRole("button", { name: "Try again" }).click();
  await expectOnlyTheEr(page, PASIG_ER);
});

test("Nearest ER now says when the signal is slow, and offers to type while finding you", async ({
  page,
}) => {
  await page.clock.install();
  await neverLocate(page);
  await page.goto("/");
  await erButton(page).click();
  await page.clock.runFor(5_000);
  await expect(page.getByText("Still finding you.")).toBeVisible();
  await page.getByRole("button", { name: "Type a place" }).click();
  await page.route("**/api/nearby", () => undefined);
  await page.getByRole("textbox", { name: "Type a place" }).fill("Pasig");
  await page.clock.runFor(1_000);
  await page.locator("#spots button").first().click();
  await expect(page.getByText("Finding hospitals")).toBeVisible();
  await page.clock.runFor(5_000);
  await expect(page.getByText("Still looking. Your signal may be slow.")).toBeVisible();
});

test("Nearest ER now outside the Philippines leads to another place, then the ER", async ({
  page,
}) => {
  await allowLocation(page, HONG_KONG);
  await page.goto("/");
  await erButton(page).click();
  await expect(
    page.getByRole("heading", { name: "You are outside the Philippines" }),
  ).toBeFocused();
  await expectSound(page);
  await page.getByRole("button", { name: "Choose another place" }).click();
  await page.getByRole("textbox", { name: "Type a place" }).fill("Pasig");
  await page.locator("#spots button").first().click();
  await expect(rows(page)).toHaveCount(1);
  await expect(marks(page)).toBeVisible();
  // The answer that did not help is not worth going back to.
  await page.goBack();
  await expect(erButton(page)).toBeVisible();
});

test("a late position or answer changes nothing for someone who went back", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (found) => {
      addEventListener("found", () => {
        found({ coords: { latitude: 14.5605, longitude: 121.0765 } } as GeolocationPosition);
      });
    };
  });
  let asked = 0;
  let answer = () => {};
  await page.route("**/api/nearby", async (route) => {
    asked += 1;
    await new Promise<void>((done) => (answer = done));
    await route.continue();
  });
  const find = () => page.evaluate(() => dispatchEvent(new Event("found")));
  await page.goto("/");
  await erButton(page).click();
  await expect(page.getByText("Finding you")).toBeVisible();
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
  await find();

  await erButton(page).click();
  await expect(page.getByText("Finding you")).toBeVisible();
  await find();
  await expect.poll(() => asked).toBe(1);
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
  const arrived = page.waitForResponse("**/api/nearby");
  answer();
  await (await arrived).finished();
  // The page has had time to show it.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));
  await expect(startTitle(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  expect(asked).toBe(1);
});

test("on a phone on its side, the ER needs no scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await allowLocation(page, PASIG);
  await page.goto("/");
  await expectOnFirstScreen(page, startTitle(page), erButton(page));
  const [title, form] = [
    await startTitle(page).boundingBox(),
    await page.locator(".form").boundingBox(),
  ];
  expect((title?.x ?? 0) + (title?.width ?? 0)).toBeLessThanOrEqual(form?.x ?? 0);
  await expectSound(page);
  await erButton(page).click();
  await expectOnlyTheEr(page, PASIG_ER);
  await expectOnFirstScreen(
    page,
    rows(page).getByRole("link", { name: /^Directions / }),
    rows(page).getByRole("link", { name: /^Call / }),
  );
});

test("a card says the number to call, or that we have none", async ({ page }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  const count = await rows(page).count();
  const calls = rows(page).getByRole("link", { name: /^Call / });
  await expect(calls).not.toHaveCount(count);
  const none = rows(page).getByRole("button", { name: "We have no phone number", disabled: true });
  await expect(none.filter({ visible: true })).toHaveCount(count - (await calls.count()));
  await expect(
    rows(page)
      .first()
      .getByText(/^\(\d+\) [\d ]+$/),
  ).toBeVisible();
});

for (const path of ["/", "/er/", "/pinakamalapit-na-er/"])
  test(`each screen of ${path} has one main heading, with the others in order under it`, async ({
    page,
  }) => {
    const expectHeadings = async (main: string | RegExp) => {
      await expect(mainHeading(page)).toHaveText([main]);
      const { violations } = await new AxeBuilder({ page })
        .withRules(["heading-order", "page-has-heading-one", "aria-allowed-attr"])
        .analyze();
      expect(violations).toEqual([]);
    };
    await page.goto(path);
    const start = page.locator("#start-title");
    await expectHeadings((await start.textContent()) ?? "");
    await expect(page.getByRole("banner").getByRole("heading")).toHaveCount(0);

    await allowLocation(page, PASIG);
    await page.route("**/api/nearby", (route) => route.fulfill({ status: 500, body: "Down" }));
    await page.locator("#er-now").click();
    await expectHeadings("Something went wrong");
    await page.route("**/api/nearby", () => undefined);
    await page.getByRole("button", { name: "Try again" }).click();
    await expectHeadings("Finding hospitals");
    await page.unrouteAll();
    await page.reload();
    await expectHeadings("Near you");
    await expect(rows(page).getByRole("heading")).toHaveText([PASIG_ER]);
  });

test("large text does not break a word in a title", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await allowLocation(page, PASIG);
  await page.route("**/api/nearby", (route) => route.fulfill({ status: 500, body: "Down" }));
  await page.goto("/");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await erButton(page).click();
  const title = page.locator("#problem-title");
  const broken = () =>
    title.evaluate((one) => {
      const text = one.firstChild;
      const words = [...one.textContent.matchAll(/\S+/g)];
      return words.flatMap(({ 0: word, index }) => {
        const range = document.createRange();
        if (text) range.setStart(text, index);
        if (text) range.setEnd(text, index + word.length);
        return range.getClientRects().length > 1 ? word : [];
      });
    });
  await expect(title).toHaveText("Something went wrong");
  expect(await broken()).toEqual([]);
  await page.route("**/api/nearby", (route) => route.abort());
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(title).toHaveText("No connection");
  expect(await broken()).toEqual([]);
});

test("the pin fits a small screen with text at twice the size", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await allowLocation(page, PASIG);
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(near(page, "you")).toBeVisible();
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await expectNothingCutOff(page);
  await expectSound(page);
  await page.goBack();
  await erButton(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expectNothingCutOff(page);
  await expectSound(page);
});

for (const er of Object.values(ER_PAGES)) {
  const { path } = er;
  const inStart = (page: Page, name: string) =>
    page.locator("#start").getByRole("button", { name });
  const locate = (page: Page) => inStart(page, er.locate);
  const typePlace = (page: Page) => inStart(page, er.type);

  test(`${path} asks for the location only after a tap, which leads to the nearest ER`, async ({
    page,
  }) => {
    const located = await countLocating(page);
    await page.goto(path);
    await expect(erTitle(page, er)).toBeVisible();
    await expect(mainHeading(page)).toHaveCount(1);
    await page.waitForTimeout(500);
    expect(located()).toBe(0);
    await expectOnFirstScreen(page, erTitle(page, er), locate(page), typePlace(page));
    await expectSound(page);
    await locate(page).click();
    await expectOnlyTheEr(page, PASIG_ER);
    await expect(mainHeading(page)).toHaveCount(1);
    expect(located()).toBe(1);
    await expectSound(page);
    await page.goBack();
    await expect(erTitle(page, er)).toBeFocused();
    await expect(page).toHaveURL(path);
    expect(located()).toBe(1);
  });

  test(`${path} needs no tap when the location is already allowed, whatever HMO is saved`, async ({
    page,
  }) => {
    await comeBack(page);
    await expect(near(page, "you")).toBeVisible();
    const sent: unknown[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/nearby")) sent.push(request.postDataJSON());
    });
    await page.goto(path);
    await expectOnlyTheEr(page, PASIG_ER);
    expect(sent).toEqual([{ lat: PASIG.latitude, lon: PASIG.longitude }]);
  });

  test(`on ${path}, someone who refuses the location can type a place, by keyboard`, async ({
    page,
  }) => {
    await refuseLocation(page);
    await page.goto(path);
    await locate(page).press("Enter");
    await expect(page.getByText("Location is off. Type a place instead.")).toBeVisible();
    const input = page.getByRole("textbox", { name: "Type a place" });
    await expect(input).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(erTitle(page, er)).toBeVisible();
    await typePlace(page).press("Enter");
    await input.fill("Burnham Park");
    await expect(page.locator("#spots button").first()).toBeVisible();
    await input.press("Enter");
    await page.keyboard.press("Enter");
    await expectOnlyTheEr(page, "Baguio Medical Center", "Burnham Park");
    await page.goBack();
    await expect(erTitle(page, er)).toBeFocused();
  });

  for (const [width, height] of [
    [320, 640],
    [740, 360],
    [1280, 800],
  ] as const)
    test(`${path} fits ${width} by ${height}, also with text at twice the size`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      await expectOnFirstScreen(page, erTitle(page, er), locate(page), typePlace(page));
      for (const size of ["100%", "200%"]) {
        await page.evaluate((text) => (document.documentElement.style.fontSize = text), size);
        await expectNothingCutOff(page);
        await expectSound(page);
        const low = await page
          .locator("#start :is(button, .cities a):visible")
          .evaluateAll(
            (all) => all.filter((one) => one.getBoundingClientRect().height < 44).length,
          );
        expect(low).toBe(0);
      }
    });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  for (const er of Object.values(ER_PAGES))
    test(`${er.path} still says what to do and what the levels mean`, async ({ page }) => {
      await page.goto(er.path);
      await expect(erTitle(page, er)).toBeVisible();
      for (const text of er.says) await expect(page.getByText(text)).toBeVisible();
      await expect(page.locator("noscript p")).toHaveText(er.needs);
      await expect(page.locator("noscript p")).toBeVisible();
      await expect(page.getByRole("link", { name: er.maps })).toBeVisible();
      await expect(page.getByRole("link", { name: er.all })).toBeVisible();
      await expect(page.locator("main").getByRole("button")).toHaveCount(0);
      await expect(page.locator(".cities")).toBeHidden();
    });
});
