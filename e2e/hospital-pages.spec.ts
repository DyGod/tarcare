import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  chooseHmo,
  comeBack,
  expectSound,
  expectSoundAtAnySize,
  filesOnPhone,
  near,
  readTheForm,
  useOwnNetwork,
} from "./page.ts";

test.beforeEach(useOwnNetwork);

// These depend on data/places.json and the made-up listings.
const MANY = { address: "/hospitals/659/", listed: 11 };
const NO_HMO = "/hospitals/1/";
// The only one within reach that lists Maxicare, and its own nearest ER.
const LONE = "/hospitals/127/";
const NO_POINT = "/hospitals/2/";
const INFIRMARY = "/hospitals/337/";
const PROVINCE = "/hospitals/metro-manila/";
const TOWN = "/hospitals/metro-manila/quezon-city/";
const SOURCE = "See the hospital's list of HMOs";
const SOURCES =
  "Getwell: from a call to the hospital. Lacson & Lacson: from a visitor's update. Metrocare: from its own list. The others: from the hospital's website.";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const link = (page: Page, name: string) => page.getByRole("main").getByRole("link", { name });
const watchFaults = (page: Page) => {
  const faults: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") faults.push(message.text());
  });
  page.on("pageerror", ({ message }) => faults.push(message));
  return faults;
};

test("each kind of page is sound, also with large text and on the smallest screen", async ({
  page,
}) => {
  const faults = watchFaults(page);
  for (const address of [MANY.address, NO_HMO, NO_POINT, INFIRMARY, PROVINCE, "/hospitals/"]) {
    await page.goto(address);
    await expectSoundAtAnySize(page);
  }
  // The data for search engines is no script, so the security policy lets it be.
  expect(faults).toEqual([]);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("someone gets from the first page to a hospital and its HMOs", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("contentinfo").getByRole("link", { name: "All hospitals" }).click();
    await link(page, "Metro Manila").click();
    await page.locator(`a[href="${MANY.address}"]`).click();
    await expect(page).toHaveURL(MANY.address);
    await expect(page.locator(".hmos li")).toHaveCount(MANY.listed);
    await expect(page.locator(".hmos li").first()).toHaveText(/^iCare\s*Checked \d+ \w+ \d{4}$/);
    await expect(link(page, SOURCE)).toHaveAttribute("href", "https://example.com/made-up");
    await expect(page.getByText(SOURCES)).toBeVisible();
    await expect(link(page, "Directions")).toBeVisible();
    await expect(link(page, "Call")).toHaveAttribute("href", /^tel:\+63/);
    await expect(page.locator(".answer")).toHaveText(
      /^World Citi Medical Center in Quezon City, Metro Manila lists 11 HMOs\. We last checked on \d+ \w+ \d{4}\. A plan can still exclude it\. Call first\.$/,
    );
  });

  test("a hospital that is not on the map gets no directions", async ({ page }) => {
    await page.goto(NO_POINT);
    await expect(link(page, "Directions")).toHaveCount(0);
    await expect(link(page, "Search Google Maps")).toHaveAttribute("href", /search.*Bangued/);
    await expect(page.locator(".answer")).toContainText("We do not know yet which HMOs");
    await expect(page.locator(".answer")).toContainText("A plan can still exclude it.");
  });
});

test("each HMO has its card and the day we checked, and under the list is where that is from", async ({
  page,
}) => {
  await page.goto(MANY.address);
  await expect(page.getByRole("heading", { name: "Accredited HMO List" })).toBeVisible();
  const rows = page.locator(".hmos li");
  const row = (name: string) => rows.filter({ hasText: name });
  await expect(rows.locator(".hmo-card")).toHaveCount(MANY.listed);
  await expect(row("Maxicare").locator("use")).toHaveAttribute("href", "#card-maxicare");
  await expect(row("Carewell").locator("use")).toHaveAttribute("href", "#card-other");
  await expect(rows.getByTitle(/^Checked \d+ [A-Z][a-z]+ \d{4}$/)).toHaveCount(MANY.listed);

  // Only the name of a main HMO leads on, to the page of that HMO.
  await expect(row("Maxicare").getByRole("link")).toHaveAttribute("href", "/hmo/maxicare/");
  await expect(row("Carewell").getByRole("link")).toHaveCount(0);
  await expect(rows.getByRole("link")).toHaveCount(await rows.locator("a[href^='/hmo/']").count());

  const said = page.getByText(SOURCES);
  await expect(said).toBeVisible();
  // One button for the one page, however many HMOs are on it.
  const source = page.locator(".sources").getByRole("link");
  await expect(source).toHaveCount(1);
  await expect(source).toHaveAccessibleName(SOURCE);
  await expect(source).toHaveAttribute("href", "https://example.com/made-up");
  expect((await source.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole("link", { name: "Website", exact: true })).toHaveCount(1);
});

test("a list by town shows a few HMOs of a hospital, and the name of the town stays in view", async ({
  page,
  browserName,
}) => {
  await page.goto(PROVINCE);
  const main = page.getByRole("main");
  const town = main
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Quezon City" }) });
  await expect(town.getByText(/^\d+ hospitals and \d+ infirmar/)).toBeVisible();
  const place = town.getByRole("listitem").filter({ hasText: "World Citi Medical Center" });
  await expect(place.getByText("(02) 8423 7100")).toBeVisible();
  await expect(place.getByText("L3", { exact: true })).toBeVisible();
  await expect(place.locator(".hmo-card")).toHaveCount(4);
  await expect(place.getByText("+7", { exact: true })).toBeVisible();
  await expect(place.locator(".preview")).toMatchAriaSnapshot(
    "- paragraph: 'HMOs: iCare, Maxicare, Cocolife, ValuCare and 7 more'",
  );

  // Going down and up again by keyboard, what has the focus is never behind the name of the town.
  const header = town.getByRole("heading");
  await place.scrollIntoViewIfNeeded();
  // Not 1, because it can stand between two pixels.
  await expect(header).toBeInViewport({ ratio: 0.95 });
  await place.getByRole("link").first().focus();
  // Safari goes to links only with Option, unless its settings say otherwise.
  const option = browserName === "webkit" ? "Alt+" : "";
  for (const key of ["Tab", "Tab", ...Array<string>(12).fill("Shift+Tab")]) {
    await page.keyboard.press(option + key);
    const name = await header.boundingBox();
    const focused = await page.locator(":focus").boundingBox();
    if (!name || !focused) throw new Error("Nothing has the focus.");
    const isBehind = focused.y < name.y + name.height && focused.y + focused.height > name.y;
    expect(isBehind).toBe(false);
  }
});

test("each hospital in a list is as high as the others, with or without HMOs or a phone number", async ({
  page,
}) => {
  const uneven = () =>
    page.locator("ul:has(> .place)").evaluateAll((lists) =>
      lists.flatMap((list) => {
        const high = [...list.children].map((place) => place.getBoundingClientRect().height);
        return Math.max(...high) - Math.min(...high) > 0.5 ? [high.join(" ")] : [];
      }),
    );
  for (const address of [PROVINCE, TOWN]) {
    await page.goto(address);
    const listed = page.locator(".towns > .place");
    await expect(listed.filter({ hasText: "HMOs not known yet" }).first()).toBeVisible();
    await expect(listed.filter({ has: page.locator(".hmo-card") }).first()).toBeVisible();
    await expect(listed.filter({ hasNot: page.locator("[data-phone]") }).first()).toBeVisible();
    expect(await uneven()).toEqual([]);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    expect(await uneven()).toEqual([]);
  }
});

test("a tap anywhere on a hospital in a list opens its page, but one on its number calls it", async ({
  page,
  browserName,
}) => {
  const inside = (list: string) =>
    page.locator(`${list} .place`).filter({ has: page.locator(`> a[href="${MANY.address}"]`) });
  const tapOn = async (part: Locator, x: number, y: number) => {
    const box = await part.boundingBox();
    if (!box) throw new Error("There is nothing to tap.");
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  };
  for (const [address, list, part] of [
    [PROVINCE, "main", ".preview"],
    [TOWN, "#listed", ".preview"],
    [TOWN, "#icare", ".checked"],
  ] as const) {
    const place = inside(list);
    await page.goto(address);
    // Whoever cannot see it hears of one link, with the name.
    await expect(place.locator('a[href^="/"]')).toHaveCount(1);
    for (const [on, x, y] of [
      [place, 0.97, 0.5],
      [place, 0.03, 0.96],
      [place.locator(part), 0.05, 0.5],
    ] as const) {
      await place.scrollIntoViewIfNeeded();
      await tapOn(on, x, y);
      await expect(page).toHaveURL(MANY.address);
      await page.goBack();
      await expect(page).toHaveURL(address);
    }
    await place.scrollIntoViewIfNeeded();
    // The WebKit of the tests opens no tab for a middle click on any link. Safari does.
    if (browserName !== "webkit") {
      const tab = page.context().waitForEvent("page");
      await place.click({ button: "middle", position: { x: 4, y: 4 } });
      await expect(await tab).toHaveURL(MANY.address);
    }
    await page.keyboard.press("Escape");
    await place.getByRole("link").first().focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(MANY.address);
  }

  await page.goto(TOWN);
  await page.evaluate(() => {
    document.addEventListener("click", (event) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      document.title = link?.href ?? "";
      event.preventDefault();
    });
  });
  const place = inside("#listed");
  const number = place.locator('a[href^="tel:"]');
  await place.scrollIntoViewIfNeeded();
  expect((await number.boundingBox())?.height).toBeGreaterThanOrEqual(24);
  for (const [x, y] of [
    [0.5, 0.5],
    [0.02, 0.05],
    [0.98, 0.95],
  ] as const) {
    await tapOn(number, x, y);
    await expect(page).toHaveTitle(/^tel:\+63/);
  }
});

test("a result leads to the hospital's page, and Back to the results", async ({ page }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  const name = await page.locator("#places h3").first().innerText();
  await page.getByRole("link", { name, exact: true }).press("Enter");
  await expect(title(page)).toHaveText(name);
  await page.goBack();
  await expect(near(page, "you")).toBeVisible();
});

test("finding others near a hospital starts from it, and Back leads to it again", async ({
  page,
}) => {
  await page.goto(MANY.address);
  const name = await title(page).innerText();
  await link(page, "Other hospitals near here").click();
  await page.locator("#which").getByRole("button", { name: "Maxicare" }).click();
  await expect(near(page, name)).toBeVisible();
  await expect(page).toHaveURL("/#hmo=maxicare&near=659&others=1");
  await page.goBack();
  await expect(page.getByRole("button", { name: `My place ${name}` })).toBeVisible();
  await page.goBack();
  await expect(title(page)).toHaveText(name);
});

test("someone who allows their location still gets what is near the hospital", async ({ page }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await page.goto(NO_HMO);
  await link(page, "Other hospitals near here").click();
  await expect(
    page.getByRole("heading", {
      name: /^No other Maxicare .* confirmed near Abra Provincial Hospital yet$/,
    }),
  ).toBeVisible();
});

test("others near a hospital never hide that it is also the nearest ER", async ({ page }) => {
  await page.goto(LONE);
  const name = await title(page).innerText();
  await link(page, "Other hospitals near here").click();
  await page.locator("#which").getByRole("button", { name: "Maxicare" }).click();
  // It lists Maxicare itself, and no other hospital within reach does.
  await expect(
    page.getByRole("heading", { name: `No other Maxicare hospital confirmed near ${name} yet` }),
  ).toBeVisible();
  await expect(page.locator("#places h3").first()).toBeVisible();
  await expect(page.locator("#places h3").filter({ hasText: name })).toHaveCount(0);
  const er = page.locator("#risk");
  await expect(er).toContainText(name);
  await expect(er.getByRole("link", { name: `Directions to ${name}` })).toBeVisible();
});

test("while the hospital is looked up, and when that fails, nothing they picked is lost", async ({
  page,
}) => {
  await page.goto(MANY.address);
  const name = await title(page).innerText();
  let answer = () => {};
  const asked = new Promise<void>((done) => (answer = done));
  await page.route("**/api/places", async (route) => {
    await asked;
    await route.abort();
  });
  await link(page, "Other hospitals near here").click();
  await page.locator("#which").getByRole("button", { name: "Maxicare" }).click();
  await expect(page.getByRole("status").getByText("Finding the hospital")).toBeVisible();
  await expect(page.locator("#asked")).toContainText("Maxicare near the hospital you came from");
  answer();
  await expect(page.getByRole("heading", { name: "No connection" })).toBeVisible();
  await expectSound(page);
  await page.goBack();
  await expect(
    page.getByRole("button", { name: "My place The hospital you came from" }),
  ).toBeVisible();
  await expectSound(page);
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await expect(page.getByRole("heading", { name: "No connection" })).toBeVisible();
  await page.unroute("**/api/places");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(near(page, name)).toBeVisible();
  await page.reload();
  await expect(near(page, name)).toBeVisible();
});

test("the hospital they had open is known without a signal", async ({ page, browserName }) => {
  // The WebKit of macOS, which Safari uses, does answer from what it kept.
  test.skip(browserName === "webkit", "The WebKit of the tests keeps no page to read again.");
  await chooseHmo(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.goto(MANY.address);
  const name = await title(page).innerText();
  await page.context().setOffline(true);
  await link(page, "Suggest an update").click();
  await expect(page.getByRole("button", { name: /^Hospital / })).toContainText(name);
  await page.context().setOffline(false);
});

test.describe("without a service worker", () => {
  // In WebKit, a test cannot stop a request of a page that has one.
  test.use({ serviceWorkers: "block" });

  test("a report says when the hospital could not be looked up, and tries again", async ({
    page,
  }) => {
    await page.goto(MANY.address);
    const name = await title(page).innerText();
    await page.route(`**${MANY.address}`, (route) => route.abort());
    await link(page, "Suggest an update").click();
    const place = page.getByRole("button", { name: /^Hospital / });
    await expect(place).toHaveAccessibleDescription(
      "No connection. Check your signal, then try again.",
    );
    await expectSound(page);
    await page.getByLabel("HMO", { exact: true }).selectOption("PhilCare");
    await page.waitForFunction(() => JSON.stringify(history.state).includes("philcare"));
    await page.reload();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await page.unroute(`**${MANY.address}`);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(place).toContainText(name);
    await expect(place).toHaveAccessibleDescription("");
    await expect(page.getByLabel("HMO", { exact: true })).toHaveValue("philcare");
    await expect(page).toHaveURL("/report/");
  });
});

test("a report has the hospital filled in, also for one that is not on the map", async ({
  page,
}) => {
  await page.goto(NO_POINT);
  const name = await title(page).innerText();
  await link(page, "Do you know which HMOs it takes? Tell us").click();
  const place = page.getByRole("button", { name: /^Hospital / });
  await expect(place).toContainText(name);
  await expect(place).toContainText("Bangued, Abra");
  await expect(page).toHaveURL("/report/");
  await page.reload();
  await expect(place).toContainText(name);
  await page.getByLabel("HMO", { exact: true }).selectOption("PhilCare");
  await page.getByLabel("Yes", { exact: true }).check();
  await page.getByLabel("I called the hospital").check();
  await readTheForm(page);
  await page.getByRole("button", { name: "Send update" }).click();
  await expect(page.getByText(`PhilCare at ${name}`)).toBeVisible();
});

test("a link to a hospital that is not there opens the page as usual", async ({ page }) => {
  for (const hash of ["#at=999999", "#at=x", "#at=1/../terms"]) {
    await page.goto("about:blank");
    await page.goto(`/report/${hash}`);
    await expect(page.getByRole("button", { name: "Hospital Choose" })).toBeVisible();
    await expect(page.locator("#unstarted")).toBeHidden();
  }
  await comeBack(page);
  await page.goto("about:blank");
  await page.goto("/#near=999999&others=1");
  await expect(
    page.getByText("We do not know where that hospital is. Type a place instead."),
  ).toBeVisible();
});

test("the service worker leaves the pages of hospitals to the network", async ({ page }) => {
  await chooseHmo(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const response = await page.goto(MANY.address);
  expect(response?.fromServiceWorker()).toBe(false);
  await expect(page.locator(".hmos li")).toHaveCount(MANY.listed);
  const kept = await filesOnPhone(page);
  expect(kept).toContain("/report/");
  expect(kept.filter((file) => /hospitals|pictures/.test(file))).toEqual([]);
});
