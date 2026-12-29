import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  box,
  openSheet,
  spots,
  type,
  chooseHmo,
  expectNothingCutOff,
  expectSound,
  expectSoundAtAnySize,
  near,
  neverLocate,
  showHospitals,
  startTitle,
  useMyLocation,
  watchAddresses,
  watchRequests,
  useOwnNetwork,
} from "./page.ts";

test.beforeEach(useOwnNetwork);

test("shows the nearest places to one that was typed", async ({ page }) => {
  await type(page, "pasig");
  await expect(page.locator("#where").getByRole("status")).toHaveText("10 places found");
  await expectSound(page);
  await spots(page).first().click();
  await expect(near(page, "Pasig")).toBeFocused();
  await expectSound(page);
});

test("works by keyboard alone", async ({ page }) => {
  await openSheet(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("cubao");
  // Enter before the answer is there goes to the list once it is.
  await page.keyboard.press("Enter");
  await expect(spots(page).first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(near(page, "Cubao")).toBeFocused();
});

test("a search without a match still says which San Juan it is for", async ({ page }) => {
  await page.route("**/api/nearby", async (route) => {
    const response = await route.fetch();
    const answer = (await response.json()) as { places: { checked: null | string }[] };
    await route.fulfill({
      json: { ...answer, places: answer.places.map((place) => ({ ...place, checked: null })) },
    });
  });
  await type(page, "san juan");
  await spots(page).filter({ hasText: "La Union" }).first().click();
  await expect(page.getByRole("heading", { name: /confirmed near San Juan yet$/ })).toBeVisible();
  await expect(page.locator("#asked")).toContainText("near San Juan, La Union");
  await expectSoundAtAnySize(page);
});

test("saved results of one San Juan are not taken for those of another", async ({ page }) => {
  const choose = async (area: string) => {
    await box(page).fill("san juan");
    await spots(page).filter({ hasText: area }).first().click();
  };
  await openSheet(page);
  await choose("La Union");
  await expect(near(page, "San Juan")).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: /^My place/ }).click();
  await choose("Batangas");
  await expect(page.locator("#my-place")).toContainText("San Juan, Batangas");
  await page.route("**/api/nearby", (route) => route.abort());
  await showHospitals(page);
  await expect(page.locator("#saved-other")).toHaveText(
    "You asked for Maxicare near San Juan, Batangas. Nothing is saved for that.",
  );
  await expect(page.locator("#asked")).toContainText("near San Juan, La Union");
  await page.goBack();
  await expect(page.locator("#offer")).toContainText("Maxicare near San Juan, La Union");
});

test("the nearest ER to a typed place says which one it is near", async ({ page }) => {
  await page.goto("/er/");
  await page.getByRole("button", { name: "Type a place" }).click();
  await box(page).fill("san juan");
  await spots(page).filter({ hasText: "La Union" }).click();
  await expect(page.locator("#asked")).toContainText("near San Juan, La Union");
});

test("refusing location leads straight to typing", async ({ page }) => {
  await page.context().clearPermissions();
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(page.getByText("Location is off. Type a place instead.")).toBeVisible();
  await expect(box(page)).toBeFocused();
  await expectSound(page);
  await box(page).fill("cubao");
  await spots(page).first().click();
  await expect(near(page, "Cubao")).toBeVisible();
  await page.getByRole("button", { name: /Change HMO or place$/ }).click();
  await expect(startTitle(page)).toBeVisible();
  await expect(box(page)).toBeHidden();
});

test("can type while the phone is still being found", async ({ page }) => {
  await page.clock.install();
  await neverLocate(page);
  await chooseHmo(page);
  await useMyLocation(page);
  await page.clock.runFor(5_000);
  await page.getByRole("button", { name: "Type a place" }).click();
  await expect(box(page)).toBeFocused();
});

test("back, refresh and another place land where a person expects", async ({ page }) => {
  await type(page, "cubao");
  await spots(page).first().click();
  await expect(near(page, "Cubao")).toBeVisible();
  await page.reload();
  await expect(near(page, "Cubao")).toBeVisible();

  await page.getByRole("button", { name: /Change HMO or place$/ }).click();
  const place = page.getByRole("button", { name: "My place Cubao" });
  await place.click();
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeHidden();
  await expect(place).toBeFocused();

  await place.click();
  await box(page).fill("quiapo");
  await spots(page).first().click();
  await showHospitals(page);
  await expect(near(page, "Quiapo")).toBeVisible();
  await page.goBack();
  await expect(startTitle(page)).toBeFocused();
  await expect(page.getByRole("button", { name: "My place Quiapo" })).toBeVisible();
});

test("back closes the sheet, and a refresh keeps it", async ({ page }) => {
  await openSheet(page);
  await page.reload();
  await expect(box(page)).toBeVisible();
  await page.goBack();
  await expect(box(page)).toBeHidden();
  await expect(startTitle(page)).toBeFocused();
});

test("never puts what was typed or chosen in the address of a request, or a position in any", async ({
  page,
}) => {
  const addresses = watchAddresses(page);
  const requests = watchRequests(page);
  await type(page, "cubao");
  await spots(page).first().click();
  await expect(near(page, "Cubao")).toBeVisible();
  expect(requests.filter((one) => /cubao/i.test(one))).toEqual([]);
  expect((await addresses()).filter((one) => /14\.62158|121\.05011/.test(one))).toEqual([]);
});

for (const city of ["Iloilo City", "Dumaguete"])
  test(`finds ${city}, and says we are not there yet`, async ({ page }) => {
    await type(page, city);
    await spots(page).first().click();
    await expect(page.getByRole("heading", { name: "We are not there yet" })).toBeFocused();
    await expectSound(page);
    await page.getByRole("button", { name: "Choose another place" }).click();
    await box(page).fill("cubao");
    await spots(page).first().click();
    await expect(near(page, "Cubao")).toBeVisible();
    // The place we could not help with is not worth going back to.
    await page.goBack();
    await expect(startTitle(page)).toBeVisible();
  });

test("asks once for a word, and not at all for too little", async ({ page }) => {
  let asked = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/places")) asked += 1;
  });
  await openSheet(page);
  await box(page).pressSequentially("cubao", { delay: 30 });
  await expect(spots(page).first()).toBeVisible();
  await box(page).fill("cubao ");
  await box(page).fill("c");
  await expect(spots(page)).toHaveCount(0);
  await box(page).fill("--");
  await page.waitForTimeout(500);
  expect(asked).toBe(1);
});

// Its answer only comes once what this returns is called.
async function holdQuiapo(page: Page) {
  const { promise: held, resolve: release } = Promise.withResolvers<undefined>();
  await page.route("**/api/places", async (route) => {
    if (route.request().postData()?.includes("quiapo")) await held;
    await route.continue();
  });
  return () => {
    release(undefined);
  };
}

test("drops a late answer to older text", async ({ page }) => {
  const release = await holdQuiapo(page);
  await openSheet(page);
  const first = page.waitForRequest("**/api/places");
  await box(page).fill("quiapo");
  await first;
  await box(page).fill("cubao");
  await expect(spots(page).first()).toContainText("Cubao");
  const late = page.waitForResponse("**/api/places");
  release();
  await late;
  await expect(spots(page).first()).toContainText("Cubao");
});

test("Enter waits for the answer to what is typed now", async ({ page }) => {
  const release = await holdQuiapo(page);
  await type(page, "cubao");
  await expect(spots(page).first()).toContainText("Cubao");
  await box(page).fill("quiapo");
  await expect(page.getByText("Still looking. Your signal may be slow.")).toBeVisible({
    timeout: 8_000,
  });
  await expect(spots(page)).toHaveCount(0);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(box(page)).toBeFocused();
  release();
  await expect(spots(page).first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(near(page, "Quiapo")).toBeVisible();
});

test("Enter tries again when the last try failed", async ({ page }) => {
  await page.route("**/api/places", (route) => route.abort());
  await type(page, "cubao");
  await expect(page.locator("#where").getByRole("status")).toHaveText(/^No connection/);
  await page.unroute("**/api/places");
  await page.keyboard.press("Enter");
  await expect(spots(page).first()).toBeFocused();
});

test("says what to type when there is too little to look for", async ({ page }) => {
  const status = page.locator("#where").getByRole("status");
  const hint = page.getByText("A city, town, barangay, hospital or landmark.");
  await openSheet(page);
  for (const typed of ["🏥", "--", "c"]) {
    await box(page).fill(typed);
    await expect(hint).toBeVisible();
    await expect(status).toHaveText("Type at least 2 letters or numbers.");
    await box(page).fill("");
    await expect(status).toBeEmpty();
  }
  await box(page).fill("cubao");
  await expect(hint).toBeHidden();
});

test("says what happened when nothing comes back, and what to do next", async ({ page }) => {
  const status = page.locator("#where").getByRole("status");
  const maps = page.locator("#where").getByRole("link", { name: "Search Google Maps" });
  await type(page, "zzzz");
  await expect(status).toHaveText("No place found. Try a city or a landmark.");
  await expect(maps).toBeVisible();
  await expectSound(page);

  await page.route("**/api/places", (route) => route.fulfill({ status: 500, body: "Down" }));
  await box(page).fill("cubao");
  await expect(status).toHaveText(/^Something went wrong\. The problem is ours\./);
  await expect(maps).toBeVisible();

  await page.unroute("**/api/places");
  await page.route("**/api/places", (route) => route.abort());
  await box(page).fill("quiapo");
  await expect(status).toHaveText("No connection. Check your signal, then try again.");
  await expectSound(page);
  await page.unroute("**/api/places");
  await page.locator("#where").getByRole("button", { name: "Try again" }).click();
  await expect(spots(page).first()).toContainText("Quiapo");
});

test("says when the signal is slow", async ({ page }) => {
  await page.route("**/api/places", () => undefined);
  await type(page, "cubao");
  await expect(page.getByText("Still looking. Your signal may be slow.")).toBeVisible({
    timeout: 8_000,
  });
});

test("fits a small screen with text at twice the size", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openSheet(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await box(page).fill("medical city");
  await expect(spots(page).first()).toBeVisible();
  await expectSound(page);
  await expectNothingCutOff(page);
  await spots(page).first().click();
  await expect(near(page, "The Medical City")).toBeVisible();
  await expectSound(page);
  await expectNothingCutOff(page);
});

for (const height of [380, 300])
  test(`shows the text box and a match on a screen ${height} high with large text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: height === 380 ? 360 : 320, height });
    await openSheet(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await box(page).fill("medical city");
    await expect(spots(page).first().getByText("The Medical City")).toBeInViewport();
    await expect(page.locator("#where .field")).toBeInViewport({ ratio: 1 });
    await expectSound(page);
  });

// Browsers here have no keyboard on the screen, so this says what a phone does: the page stays as high as
// it was, and only the part above the keyboard is seen. An iPhone may push that part down the page.
const useKeyboard = async (page: Page) => {
  await page.addInitScript(() => {
    const seen = { height: innerHeight, offsetTop: 0, scale: 1 };
    Object.defineProperty(window, "visualViewport", {
      value: Object.assign(new EventTarget(), seen),
    });
  });
  return (seen: { height: number; offsetTop?: number; scale?: number }) =>
    page.evaluate((now) => {
      Object.assign(visualViewport ?? {}, { offsetTop: 0, scale: 1 }, now);
      visualViewport?.dispatchEvent(new Event("resize"));
    }, seen);
};
const edgesOf = async (part: Locator) => {
  const { y = NaN, height = NaN } = (await part.boundingBox()) ?? {};
  return { top: y, bottom: y + height };
};
const BESIDE = 12;

for (const { path, open, name } of [
  { path: "/", open: chooseHmo, name: "Type a place" },
  {
    path: "/report/",
    open: async (page: Page) => {
      await page.goto("/report/");
      await page.getByRole("button", { name: "Hospital Choose" }).click();
    },
    name: "Its name",
  },
])
  test(`the sheet to type a place on ${path} stands at the bottom, or above the keyboard`, async ({
    page,
  }) => {
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    const sheet = page.locator("#where");
    const field = page.locator("#where .field");
    const input = page.getByRole("textbox", { name });
    const show = await useKeyboard(page);
    await open(page);
    const start = await edgesOf(sheet);
    if (width < 768) expect(start.bottom).toBeCloseTo(height - BESIDE, 0);
    // On a computer it stands in the middle, as the one for the HMO does.
    else expect(start.top).toBeCloseTo(height - start.bottom, 0);

    await input.focus();
    for (const [covered, offsetTop] of [
      [300, 0],
      [300, 200],
      [440, 0],
    ] as const) {
      await show({ height: height - covered, offsetTop });
      const [low, high] = [offsetTop + height - covered, offsetTop];
      for (const part of [sheet, field]) {
        const { top, bottom } = await edgesOf(part);
        expect(top).toBeGreaterThanOrEqual(high);
        expect(bottom).toBeLessThanOrEqual(low);
      }
      if (width < 768) expect((await edgesOf(sheet)).bottom).toBeCloseTo(low - BESIDE, 0);
    }

    // The first results are above it too, and the text box stays put while they come and go.
    await show({ height: height - 300 });
    await input.fill("medical city");
    await expect(spots(page).nth(1)).toBeVisible();
    const typed = await edgesOf(field);
    expect((await edgesOf(spots(page).nth(1))).bottom).toBeLessThan(height - 300);
    await input.fill("zzzz");
    await expect(sheet.getByRole("status")).toHaveText(/^No (place|hospital) found/);
    expect(await edgesOf(field)).toEqual(typed);

    // Someone who zooms in moves over the sheet, so it does not follow.
    const before = await edgesOf(sheet);
    await show({ height: height / 2, offsetTop: 90, scale: 2 });
    expect(await edgesOf(sheet)).toEqual(before);
  });

for (const size of ["100%", "200%"])
  test(`the text box and a match stay above the keyboard of a small phone with text at ${size}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const show = await useKeyboard(page);
    await openSheet(page);
    await page.evaluate((text) => (document.documentElement.style.fontSize = text), size);
    await box(page).focus();
    await show({ height: 300 });
    const field = page.locator("#where .field");
    expect((await edgesOf(field)).bottom).toBeLessThanOrEqual(300);
    await box(page).fill("medical city");
    const first = spots(page).first().getByText("The Medical City");
    await expect(first).toBeVisible();
    for (const part of [field, first]) {
      const { top, bottom } = await edgesOf(part);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(300);
    }
    await expectSound(page);
  });

test("the API refuses anything that is not a place to look for", async ({ request }) => {
  const headers = { "Content-Type": "application/json" };
  for (const data of ["not json", "{}", '{"text":5}', '{"text":"a"}', '{"text":" -- "}', "null"])
    expect((await request.post("/api/places", { headers, data })).status()).toBe(400);
  const long = { text: "a".repeat(101) };
  expect((await request.post("/api/places", { data: long })).status()).toBe(400);
  const huge = await request.post("/api/places", { data: { text: "a".repeat(2_000) } });
  expect(huge.status()).toBe(413);
  // Words of the database's own search language are only words here.
  for (const text of ['cubao" OR "x', "NEAR(a b)", "keys : *", "AND OR NOT", "'; DROP TABLE spots"])
    expect((await request.post("/api/places", { data: { text } })).status()).toBe(200);
});
