import { expect, test, type Page } from "@playwright/test";
import { allowLocation, expectNothingCutOff, expectSound, PASIG, useMyLocation } from "./page.ts";

const box = (page: Page) => page.getByRole("textbox", { name: "Type a place" });
const spots = (page: Page) => page.locator("#spots button");
const near = (page: Page, place: string) =>
  page.getByRole("heading", { name: `Near ${place}`, exact: true });

async function openSheet(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Type a place" }).click();
  await expect(box(page)).toBeFocused();
}
async function type(page: Page, text: string) {
  await openSheet(page);
  await box(page).fill(text);
}

for (const [typed, name, area] of [
  ["cubao", "Cubao", "Quezon City, Metro Manila"],
  ["pasig", "Pasig", "Metro Manila"],
  ["san isidro antipolo", "San Isidro", "Antipolo, Rizal"],
  ["sm north", "SM North EDSA", "Quezon City, Metro Manila"],
  ["medical city", "The Medical City", "Pasig City, Metro Manila"],
  ["parañaque", "Parañaque", "Metro Manila"],
  ["paranaque", "Parañaque", "Metro Manila"],
  ["Brgy. Sta. Cruz, Makati", "Santa Cruz", "Makati, Metro Manila"],
  ["cub", "Cubao", "Quezon City, Metro Manila"],
  ["caloocan", "Caloocan", "Metro Manila"],
  ["laspinas", "Las Piñas", "Metro Manila"],
  ["kapitolyo pasig city", "Kapitolyo", "Pasig, Metro Manila"],
  ["brgy san roque marikina city", "San Roque", "Marikina, Metro Manila"],
  ["san isidro antipolo city", "San Isidro", "Antipolo, Rizal"],
  ["cubao qc", "Cubao", "Quezon City, Metro Manila"],
  ["san antonio quezon province", "San Antonio", "Quezon"],
  ["malapit ako sa kyapo", "Quiapo", "Manila, Metro Manila"],
  ["moa", "SM Mall of Asia", "Pasay, Metro Manila"],
  ["pgh", "UP-Philippine General Hospital", "Ermita, Manila, Metro Manila"],
  ["pup", "Polytechnic University of the Philippines", "Manila, Metro Manila"],
  ["lrt cubao", "Araneta Center - Cubao Station", "Quezon City, Metro Manila"],
  ["colon cebu", "Colon Obelisk", "Cebu City, Cebu"],
])
  test(`offers ${name} near the top for "${typed}"`, async ({ request }) => {
    const response = await request.post("/api/places", { data: { text: typed } });
    const { spots } = (await response.json()) as { spots: { name: string; area: string }[] };
    expect(spots.slice(0, 3).map((spot) => `${spot.name}, ${spot.area}`)).toContain(
      `${name}, ${area}`,
    );
  });

test("shows the nearest places to one that was typed", async ({ page }) => {
  await type(page, "pasig");
  await expect(page.locator("#where").getByRole("status")).toHaveText("10 places found");
  await expectSound(page);
  await spots(page).first().click();
  await expect(near(page, "Pasig")).toBeFocused();
  await expect(page.locator("#places > li")).toHaveCount(20);
  await expectSound(page);
});

test("works by keyboard alone", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Type a place" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.type("cubao");
  // Enter before the answer is there goes to the list once it is.
  await page.keyboard.press("Enter");
  await expect(spots(page).first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(near(page, "Cubao")).toBeFocused();
});

test("refusing location leads straight to typing", async ({ page }) => {
  await page.context().clearPermissions();
  await page.goto("/");
  await useMyLocation(page);
  await expect(page.getByText("Location is off. Type a place instead.")).toBeVisible();
  await expect(box(page)).toBeFocused();
  await expectSound(page);
  await box(page).fill("cubao");
  await spots(page).first().click();
  await expect(near(page, "Cubao")).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Find the nearest hospital" })).toBeVisible();
  await expect(box(page)).toBeHidden();
});

test("can type while the phone is still being found", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = () => undefined;
  });
  await page.goto("/");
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

  const another = page.getByRole("button", { name: "Choose another place" });
  await another.click();
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeHidden();
  await expect(another).toBeFocused();
  await expect(near(page, "Cubao")).toBeVisible();

  await another.click();
  await box(page).fill("quiapo");
  await spots(page).first().click();
  await expect(near(page, "Quiapo")).toBeVisible();
  await page.goBack();
  await expect(near(page, "Cubao")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Find the nearest hospital" })).toBeVisible();
});

test("back closes the sheet, and a refresh keeps it", async ({ page }) => {
  await openSheet(page);
  await page.reload();
  await expect(box(page)).toBeFocused();
  await page.goBack();
  await expect(box(page)).toBeHidden();
  await expect(page.getByRole("heading", { name: "Find the nearest hospital" })).toBeFocused();
});

test("never puts what was typed or chosen in an address", async ({ page }) => {
  const addresses: string[] = [];
  page.on("request", (request) => addresses.push(request.url()));
  page.on("framenavigated", (frame) => addresses.push(frame.url()));
  await type(page, "cubao");
  await spots(page).first().click();
  await expect(near(page, "Cubao")).toBeVisible();
  addresses.push(page.url());
  const links = await page
    .locator("a[href]")
    .evaluateAll((all) => all.flatMap((one) => (one instanceof HTMLAnchorElement ? one.href : [])));
  expect([...addresses, ...links].filter((one) => /cubao|14\.62158|121\.05011/i.test(one))).toEqual(
    [],
  );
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
    await expect(page.getByRole("heading", { name: "Find the nearest hospital" })).toBeVisible();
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

test("drops a late answer to older text", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/api/places", async (route) => {
    if (route.request().postData()?.includes("quiapo")) await held;
    await route.continue();
  });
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
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/api/places", async (route) => {
    if (route.request().postData()?.includes("quiapo")) await held;
    await route.continue();
  });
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

test("selecting the text with a mouse does not close the sheet", async ({ page }) => {
  await type(page, "cubao");
  await expect(spots(page).first()).toBeVisible();
  const { x, y, height } = (await box(page).boundingBox()) ?? { x: 0, y: 0, height: 0 };
  await page.mouse.move(x + 40, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(2, y + height / 2, { steps: 5 });
  await page.mouse.up();
  // The browser goes one step back a moment after it closes.
  await page.waitForTimeout(300);
  await expect(box(page)).toBeFocused();
  await expect(spots(page).first()).toBeVisible();
  // A tap beside the sheet still does.
  await page.mouse.click(2, y);
  await expect(box(page)).toBeHidden();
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
  await page.goto("/");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await page.getByRole("button", { name: "Type a place" }).click();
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
    await page.goto("/");
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await page.getByRole("button", { name: "Type a place" }).click();
    await box(page).fill("medical city");
    await expect(spots(page).first().getByText("The Medical City")).toBeInViewport();
    await expect(page.locator("#where .field")).toBeInViewport({ ratio: 1 });
    await expectSound(page);
  });

test("can still use the phone's location from the sheet", async ({ page }) => {
  await allowLocation(page, PASIG);
  await openSheet(page);
  await page.locator("#where").getByRole("button", { name: "Use my location" }).click();
  await expect(page.getByRole("heading", { name: "Nearest to you" })).toBeVisible();
});

test("the API refuses anything that is not a place to look for", async ({ request }) => {
  for (const data of ["not json", "{}", '{"text":5}', '{"text":"a"}', '{"text":" -- "}', "null"])
    expect((await request.post("/api/places", { data })).status()).toBe(400);
  const long = { text: "a".repeat(101) };
  expect((await request.post("/api/places", { data: long })).status()).toBe(400);
  const huge = await request.post("/api/places", { data: { text: "a".repeat(2_000) } });
  expect(huge.status()).toBe(413);
  // Words of the database's own search language are only words here.
  for (const text of ['cubao" OR "x', "NEAR(a b)", "keys : *", "AND OR NOT", "'; DROP TABLE spots"])
    expect((await request.post("/api/places", { data: { text } })).status()).toBe(200);
});
