import { expect, test, type Page } from "@playwright/test";
import {
  allowLocation,
  chooseHmo,
  comeBack,
  countLocating,
  ER_PAGES,
  erTitle,
  expectNothingCutOff,
  expectSound,
  near,
  PASIG,
  PASIG_ER,
  refuseLocation,
  showHospitals,
  startTitle,
  watchAddresses,
  watchRequests,
  ownNetwork,
  useOwnNetwork,
} from "./page.ts";
import { answerTiles } from "./tiles.ts";

test.beforeEach(useOwnNetwork);

test.beforeEach(({ context }) => answerTiles(context));
test.afterEach(({ context }) => context.unrouteAll({ behavior: "ignoreErrors" }));

// These depend on data/places.json and the made-up listings.
const TMC = "The Medical City";
const MAKATI_MED = "Makati Medical Center";

// The nearest ER is for any HMO, so there is none to change.
const asked = (page: Page, what: string) => {
  const change = what.startsWith("Nearest ER") ? "Change place" : "Change HMO or place";
  return expect(page.getByRole("button", { name: `${what} ${change}`, exact: true })).toBeVisible();
};
const chosen = (page: Page) => page.locator("#chosen");
const linked = (page: Page) => page.locator("#linked");
const linkSays = (page: Page) => page.locator("#linked-text");
const names = (page: Page) => page.locator("#places h3");
const input = (page: Page) => page.getByRole("textbox", { name: "Type a place" });
const h1 = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

// One address of each kind that people may have saved or sent, and what it opens. Add new kinds, and
// never take one away or change it, because then someone's link stops working.
const KINDS: [address: string, opens: (page: Page) => Promise<void>, becomes?: string][] = [
  ["/", (page) => expect(startTitle(page)).toBeVisible()],
  [
    "/#hmo=icare&near=here",
    async (page) => {
      await expect(near(page, "you")).toBeVisible();
      await asked(page, "iCare near my location");
    },
  ],
  [
    "/#hmo=icare&near=pasig",
    async (page) => {
      await expect(near(page, "Pasig")).toBeVisible();
      await expect(page.locator("#results-note")).toHaveText("Metro Manila");
      await asked(page, "iCare near Pasig");
    },
  ],
  [
    "/#hmo=icare&near=san-fernando,pampanga",
    (page) => asked(page, "iCare near San Fernando, Pampanga"),
  ],
  [
    "/#hmo=icare&near=cubao,quezon-city",
    async (page) => {
      await expect(near(page, "Cubao")).toBeVisible();
      await asked(page, "iCare near Cubao");
    },
  ],
  [
    "/#hmo=icare&near=611",
    async (page) => {
      await expect(near(page, TMC)).toBeVisible();
      await asked(page, `iCare near ${TMC}`);
    },
  ],
  [
    "/#hmo=icare&near=560&others=1",
    async (page) => {
      await expect(near(page, MAKATI_MED)).toBeVisible();
      await expect(names(page).filter({ hasText: MAKATI_MED })).toHaveCount(0);
    },
  ],
  [
    "/#hmo=icare&near=pasig&map=1",
    (page) => expect(page.getByRole("region", { name: "Map of hospitals" })).toBeVisible(),
  ],
  [
    "/#hmo=icare&near=pasig&map=1&at=560",
    (page) => expect(chosen(page).getByRole("heading", { name: MAKATI_MED })).toBeVisible(),
  ],
  [
    "/er/",
    async (page) => {
      await expect(names(page)).toHaveText([PASIG_ER]);
      await asked(page, "Nearest ER near my location");
    },
    "/er/#near=here",
  ],
  [
    "/er/#near=here",
    async (page) => {
      await expect(names(page)).toHaveText([PASIG_ER]);
      await asked(page, "Nearest ER near my location");
    },
  ],
  [
    "/er/#near=pasig",
    async (page) => {
      await expect(names(page)).toHaveText([PASIG_ER]);
      await asked(page, "Nearest ER near Pasig");
    },
  ],
  [
    "/er/#near=pasig&map=1",
    async (page) => {
      await expect(page.locator("#map")).toBeVisible();
      await asked(page, "Nearest ER near Pasig");
    },
  ],
  [
    "/pinakamalapit-na-er/",
    (page) => expect(names(page)).toHaveText([PASIG_ER]),
    "/pinakamalapit-na-er/#near=here",
  ],
  ["/pinakamalapit-na-er/#near=here", (page) => asked(page, "Nearest ER near my location")],
  [
    "/pinakamalapit-na-er/#near=pasig",
    async (page) => {
      await expect(names(page)).toHaveText([PASIG_ER]);
      await asked(page, "Nearest ER near Pasig");
    },
  ],
  [
    "/pinakamalapit-na-er/#near=pasig&map=1",
    async (page) => {
      await expect(page.locator("#map")).toBeVisible();
      await asked(page, "Nearest ER near Pasig");
    },
  ],
  ...["/map", "/map/"].map((address): (typeof KINDS)[number] => [
    address,
    (page) => expect(page.getByRole("dialog", { name: "Which HMO?" })).toBeVisible(),
    "/",
  ]),
  ...["/h/652", "/h/652/"].map((address): (typeof KINDS)[number] => [
    address,
    (page) => h1(page, /^University of the East/),
    "/hospitals/652/",
  ]),
  // The form for reports drops its mark once it has the hospital.
  [
    "/report/#at=652",
    (page) => expect(page.locator("#report-place")).toContainText("University of the East"),
    "/report/",
  ],
  ["/report/", (page) => h1(page, "Suggest an update")],
  ["/about/", (page) => h1(page, "About TarCare and how we check")],
  ["/terms/", (page) => h1(page, "Terms")],
  ["/hospitals/", (page) => h1(page, /hospitals/i)],
  ["/hospitals/652/", (page) => h1(page, /^University of the East/)],
  ["/hospitals/metro-manila/", (page) => h1(page, /Metro Manila/)],
  ["/hospitals/davao-city/", (page) => h1(page, /^Hospitals in Davao City/)],
  [
    "/hospitals/metro-manila/quezon-city/#icare",
    async (page) => {
      await h1(page, /^Hospitals in Quezon City/);
      await expect(page.getByRole("heading", { name: "iCare", exact: true })).toBeInViewport();
    },
  ],
];

for (const [address, opens, becomes = address] of KINDS)
  test(`${address} opens in a new browser, and a refresh opens the same`, async ({ page }) => {
    await allowLocation(page, PASIG);
    const requests = watchRequests(page);
    const addresses = watchAddresses(page);
    await page.goto(address);
    await opens(page);
    await expect(page).toHaveURL(becomes);
    await page.reload();
    await opens(page);
    await expect(page).toHaveURL(becomes);

    if (/^\/([a-z-]*er\/)?#/.test(address))
      expect(requests.filter((one) => /icare|pasig|san-fernando|cubao|611|560/i.test(one))).toEqual(
        [],
      );
    // Only the ways to a hospital, which everyone may know, go by position.
    const own = (await addresses()).filter(
      (one) => !one.startsWith("https://www.google.com/maps/"),
    );
    const state = await page.evaluate(() => JSON.stringify(history.state));
    expect([...own, state].filter((one) => /\d\.\d{3}|"l(at|on)"/.test(one))).toEqual([]);
  });

test("results get an address that opens the same for someone else", async ({ page, browser }) => {
  await chooseHmo(page, "Etiqa");
  await input(page).fill("parañaque");
  await page.locator("#spots button").first().click();
  await expect(near(page, "Parañaque")).toBeVisible();
  await expect(page).toHaveURL("/#hmo=etiqa&near=paranaque");
  const here = await names(page).allTextContents();
  await page.getByRole("button", { name: "Show map" }).click();
  await expect(page).toHaveURL("/#hmo=etiqa&near=paranaque&map=1");
  await page.locator("#places .num").first().press("Enter");
  await expect(page).toHaveURL(/#hmo=etiqa&near=paranaque&map=1&at=\d+$/);

  const other = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    extraHTTPHeaders: ownNetwork(),
  });
  await answerTiles(other);
  const theirs = await other.newPage();
  await theirs.goto(page.url());
  await expect(chosen(theirs).getByRole("heading")).toHaveText(here[0] ?? "");
  expect(await names(theirs).allTextContents()).toEqual(here);
  // Back closes the map, then leads to the start with both answers filled in.
  await theirs.goBack();
  await expect(near(theirs, "Parañaque")).toBeVisible();
  await expect(theirs).toHaveURL("/#hmo=etiqa&near=paranaque");
  await theirs.goBack();
  await expect(startTitle(theirs)).toBeVisible();
  await expect(theirs).toHaveURL("/");
  await expect(theirs.getByRole("button", { name: "My HMO Etiqa" })).toBeVisible();
  await expect(theirs.getByRole("button", { name: "My place Parañaque" })).toBeVisible();
  // Only what someone picks by hand is kept.
  expect(await theirs.evaluate(() => localStorage.getItem("hmo"))).toBeNull();
  await other.unrouteAll({ behavior: "ignoreErrors" });
  await other.close();
});

test("an address typed with a question mark opens the same, and gets a #", async ({ page }) => {
  await page.goto("/?hmo=iCare&near=Pasig");
  await expect(near(page, "Pasig")).toBeVisible();
  await expect(page).toHaveURL("/#hmo=icare&near=pasig");
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("over plain HTTP, a link opens the same on HTTPS", async ({ page, baseURL }) => {
  await page.route(/^https?:\/\/tarcare\.test\//, async (route) => {
    const { pathname } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${baseURL ?? ""}${pathname}` }) });
  });
  await page.goto("http://tarcare.test/#hmo=icare&near=pasig");
  await expect(page).toHaveURL("https://tarcare.test/#hmo=icare&near=pasig");
  await expect(near(page, "Pasig")).toBeVisible();
});

test("without a location allowed, a link fills in the start, and one tap goes on", async ({
  page,
}) => {
  const located = await countLocating(page);
  for (const [link, title, path] of [
    ["/#hmo=icare&near=here&map=1", startTitle, "/"],
    ["/er/#near=here", erTitle, "/er/"],
    ["/#near=here", startTitle, "/"],
  ] as const) {
    await page.goto("about:blank");
    await page.goto(link);
    await expect(title(page)).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(path);
  }
  await expect(page.getByRole("button", { name: "My HMO Choose" })).toBeVisible();
  await expect(page.getByRole("button", { name: "My place My location" })).toBeVisible();
  expect(located()).toBe(0);

  await page.goto("about:blank");
  await page.goto("/#hmo=icare&near=here&map=1");
  await expect(page.getByRole("button", { name: "My HMO iCare" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await expect(page).toHaveURL("/#hmo=icare&near=here&map=1");
  await expect(page.locator("#map")).toBeVisible();
  expect(located()).toBe(1);
});

test("a link for the map without an HMO asks for it, and then opens the map", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.goto("/#near=here&map=1");
  await page.locator("#which").getByRole("button", { name: "Etiqa" }).click();
  await expect(page.locator("#map")).toBeVisible();
  await expect(page).toHaveURL("/#hmo=etiqa&near=here&map=1");
  await page.goBack();
  await expect(near(page, "you")).toBeVisible();
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
});

test("a link for the map still opens it after another place is filled in on the start", async ({
  page,
}) => {
  await page.goto("/#hmo=icare&near=here&map=1");
  await page.getByRole("button", { name: "My place My location" }).click();
  await input(page).fill("cubao");
  await page.locator("#spots button").first().click();
  await expect(page.getByRole("button", { name: "My place Cubao" })).toBeVisible();
  await showHospitals(page);
  await expect(page.locator("#map")).toBeVisible();
  await expect(page).toHaveURL("/#hmo=icare&near=cubao,quezon-city&map=1");
});

test("a link for another HMO is used, and the person's own one is one tap away", async ({
  page,
}) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await page.goto("/#hmo=icare&near=pasig");
  await asked(page, "iCare near Pasig");
  await expect(linked(page)).toContainText("This link is for iCare");
  await expect(near(page, "Pasig")).toHaveAccessibleDescription(/This link is for iCare$/);
  await expectSound(page);
  expect(await page.evaluate(() => localStorage.getItem("hmo"))).toBe("maxicare");
  await page.reload();
  await linked(page).getByRole("button", { name: "Use Maxicare" }).click();
  await asked(page, "Maxicare near Pasig");
  await expect(near(page, "Pasig")).toBeFocused();
  await expect(linked(page)).toBeHidden();
  await expect(page).toHaveURL("/#hmo=maxicare&near=pasig");

  // A link for their own HMO says nothing, and neither does one for only the nearest ER.
  for (const link of ["/#hmo=maxicare&near=pasig", "/er/#hmo=icare&near=pasig"]) {
    await page.goto(link);
    await expect(names(page).first()).toBeVisible();
    await expect(linked(page)).toBeHidden();
  }
});

test("on the map, the person's own HMO keeps the map open, and Back closes it", async ({
  page,
}) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await page.goto("/#hmo=icare&near=pasig&map=1&at=560");
  await expect(chosen(page).getByRole("heading", { name: MAKATI_MED })).toBeVisible();
  await linked(page).getByRole("button", { name: "Use Maxicare" }).press("Enter");
  await expect(linked(page)).toBeHidden();
  await expect(page).toHaveURL("/#hmo=maxicare&near=pasig&map=1&at=560");
  await expect(page.locator("#map")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#map")).toBeHidden();
  await asked(page, "Maxicare near Pasig");
});

test("an HMO we do not know leaves that answer empty and says so", async ({ page }) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await page.goto("/#hmo=philhealth&near=pasig");
  await expect(startTitle(page)).toBeVisible();
  await expect(linked(page)).toContainText("We do not know the HMO in this link.");
  await expect(page.getByRole("button", { name: "My HMO Choose" })).toBeVisible();
  await expect(page.getByRole("button", { name: "My place Pasig" })).toBeVisible();
  await expectSound(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "My HMO Choose" })).toBeVisible();
  await linked(page).getByRole("button", { name: "Use Maxicare" }).click();
  await expect(page.getByRole("button", { name: "My HMO Maxicare" })).toBeVisible();
  await expect(startTitle(page)).toBeFocused();
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await asked(page, "Maxicare near Pasig");

  // Nor does a place that cannot be one stand there as an answer without words.
  await page.goto("/#hmo=philhealth&near=🏥");
  await expect(page.getByRole("button", { name: "My HMO Choose" })).toBeVisible();
  await expect(page.getByRole("button", { name: "My place Choose" })).toBeVisible();
});

test("an HMO and a place that we do not know are both said at once", async ({ page }) => {
  for (const place of ["atlantis", "🏥"]) {
    await page.goto("about:blank");
    await page.goto(`/#hmo=nope&near=${place}`);
    for (const open of [() => Promise.resolve(), () => page.reload()]) {
      await open();
      await expect(linkSays(page)).toHaveText("We do not know the HMO or the place in this link.");
      await expect(page.getByRole("button", { name: "My HMO Choose" })).toBeVisible();
      await expect(page.getByRole("button", { name: "My place Choose" })).toBeVisible();
    }
  }
  await expectSound(page);
  // Then only the place is missing.
  await page.getByRole("button", { name: "My HMO" }).click();
  await page.locator("#which").getByRole("button", { name: "Etiqa" }).click();
  await expect(page.locator("#where-note")).toHaveText(
    "We do not know the place in this link. Type a place instead.",
  );
  await page.keyboard.press("Escape");
  await expect(linkSays(page)).toHaveText("We do not know the place in this link.");
  await page.getByRole("button", { name: "My place" }).click();
  await input(page).fill("cubao");
  await page.locator("#spots button").first().click();
  await showHospitals(page);
  await asked(page, "Etiqa near Cubao");
  await page.goBack();
  await expect(linked(page)).toBeHidden();
});

test("a link without an HMO says at once that we do not know its place", async ({ page }) => {
  await page.goto("/#near=atlantis");
  const which = page.locator("#which");
  await expect(which.getByRole("status").first()).toHaveText(
    "We do not know the place in this link.",
  );
  await expectSound(page);
  await page.keyboard.press("Escape");
  await expect(linkSays(page)).toHaveText("We do not know the place in this link.");
  await expect(page.getByRole("button", { name: "My place Choose" })).toBeVisible();

  await page.goto("/#near=pasig-city");
  await expect(which).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "My place Pasig" })).toBeVisible();
  await expect(linked(page)).toBeHidden();
});

test("the start shows the real name of a place, and never the words of a link", async ({
  page,
}) => {
  let answer = () => {};
  const waited = new Promise<void>((done) => (answer = done));
  await page.route("**/api/places", async (route) => {
    await waited;
    await route.continue();
  });
  await page.goto("/#hmo=nope&near=paranaque-city");
  await expect(page.getByRole("button", { name: "My place The place in this link" })).toBeVisible();
  answer();
  await expect(page.getByRole("button", { name: "My place Parañaque" })).toBeVisible();

  await page.goto("/#hmo=nope&near=san-fernando");
  await expect(linkSays(page)).toHaveText(
    "Several places are called San Fernando. We do not know the HMO in this link.",
  );
  await expect(page.getByRole("button", { name: "My place Choose" })).toBeVisible();
  await page.getByRole("button", { name: "My place" }).click();
  await expect(input(page)).toHaveValue("San Fernando");
});

test("a place we do not know leaves that answer empty and says so", async ({ page }) => {
  for (const place of ["zzzz", "cubaoo,quezon-city", "🏥", "14.5605,121.0765"]) {
    await page.goto("about:blank");
    await page.goto(`/#hmo=icare&near=${place}`);
    await expect(
      page.getByText("We do not know the place in this link. Type a place instead."),
    ).toBeVisible();
    await expect(input(page)).toHaveValue("");
    await expect(page).toHaveURL("/");
  }
  await expectSound(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "My HMO iCare" })).toBeVisible();
  await expect(page.getByRole("button", { name: "My place Choose" })).toBeVisible();
});

test("a name that several places share opens the place sheet with it filled in", async ({
  page,
}) => {
  await page.goto("/#hmo=icare&near=san-fernando");
  await expect(page.getByText("Which San Fernando do you mean?")).toBeVisible();
  await expect(input(page)).toHaveValue("San Fernando");
  const pampanga = page.locator("#spots button").filter({ hasText: /San Fernando\s*Pampanga/ });
  await expect(pampanga).toBeVisible();
  await page.reload();
  await expect(page.getByText("Which San Fernando do you mean?")).toBeVisible();
  await expect(input(page)).toHaveValue("San Fernando");
  await expect(pampanga).toBeVisible();
  await expectSound(page);
  await pampanga.click();
  await expect(page).toHaveURL("/#hmo=icare&near=san-fernando,pampanga");
  await asked(page, "iCare near San Fernando, Pampanga");
});

test.describe("without the service worker", () => {
  // In WebKit, a test cannot stop the requests of a page that has one.
  test.use({ serviceWorkers: "block" });

  test("without a signal, a link shows the last results and what they are for", async ({
    page,
  }) => {
    await comeBack(page);
    await expect(near(page, "you")).toBeVisible();
    await page.goto("/#hmo=maxicare&near=cubao,quezon-city");
    await expect(near(page, "Cubao")).toBeVisible();
    await page.route("**/api/**", (route) => route.abort());
    const saved = page.getByRole("heading", { name: "Maxicare near Cubao" });
    const other = page.locator("#saved-other");
    // The same place, also for someone who opens it anew, and after a refresh.
    for (const open of [
      () => page.goto("about:blank").then(() => page.goto("/#hmo=maxicare&near=cubao,quezon-city")),
      () => page.reload(),
    ]) {
      await open();
      await expect(saved).toBeVisible();
      await expect(other).toBeHidden();
    }
    await page.goto("about:blank");
    await page.goto("/#hmo=icare&near=pasig&map=1");
    await expect(saved).toBeVisible();
    await expect(other).toHaveText("You asked for iCare near Pasig. Nothing is saved for that.");
    // That says it already, also to someone whose own HMO is the saved one.
    await expect(linked(page)).toBeHidden();
    await expect(page).toHaveURL("/#hmo=icare&near=pasig&map=1");
    await page.unroute("**/api/**");
    await page.getByRole("button", { name: "Try again" }).click();
    await asked(page, "iCare near Pasig");
    await expect(page.locator("#map")).toBeVisible();

    // What was wrong with a link is no longer of use beside what they then typed.
    await page.goto("/#hmo=icare&near=atlantis");
    await expect(page.locator("#where-note")).toContainText("We do not know the place");
    await page.route("**/api/**", (route) => route.abort());
    await input(page).fill("cubao");
    await page.getByRole("button", { name: "Show the last results" }).click();
    await expect(page.locator("#saved")).toBeVisible();
    await expect(linked(page)).toBeHidden();
  });
});

test("an address changed by hand in an open tab is a new visit, and Back goes back", async ({
  page,
}) => {
  await page.goto("/#hmo=icare&near=pasig&map=1");
  await expect(page.locator("#map")).toBeVisible();
  const change = (hash: string) =>
    page.evaluate((to) => {
      location.hash = to;
    }, hash);
  await change("#hmo=etiqa&near=cubao,quezon-city");
  await expect(near(page, "Cubao")).toBeVisible();
  await asked(page, "Etiqa near Cubao");
  await expect(page.locator("#map")).toBeHidden();
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
  await page.goBack();
  await asked(page, "iCare near Pasig");
  await expect(page).toHaveURL("/#hmo=icare&near=pasig&map=1");
  await expect(page.locator("#map")).toBeVisible();

  // Also with a sheet open.
  await change("#near=zzzz&hmo=icare");
  await expect(input(page)).toBeVisible();
  await change("#hmo=icare&near=pasig");
  await expect(near(page, "Pasig")).toBeVisible();
  await expect(input(page)).toBeHidden();
});

test("the list of another link starts at its top, beside the map too", async ({ page }) => {
  await page.goto("/#hmo=icare&near=pasig&map=1&at=560");
  await expect(chosen(page)).toBeVisible();
  const scrolled = () => page.locator("#inside").evaluate(({ scrollTop }) => scrollTop);
  await page.locator("#inside").evaluate((list) => {
    list.scrollTop = 300;
  });
  expect(await scrolled()).toBeGreaterThan(0);
  await page.evaluate(() => (location.hash = "#hmo=etiqa&near=cubao,quezon-city&map=1"));
  await asked(page, "Etiqa near Cubao");
  await expect(page.locator("#map")).toBeVisible();
  await expect(chosen(page)).toBeHidden();
  await expect.poll(scrolled).toBe(0);
  await page.waitForTimeout(300);
  expect(await scrolled()).toBe(0);
});

test("a hospital that is not in the results leaves the map as it is", async ({ page }) => {
  await page.goto("/#hmo=icare&near=pasig&map=1&at=127");
  await expect(page.locator("#map")).toBeVisible();
  await expect(chosen(page)).toBeHidden();
  await expect(page).toHaveURL("/#hmo=icare&near=pasig&map=1");
});

test("what a link says fits a small screen with text at twice the size", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await comeBack(page, PASIG, "caritas");
  await page.locator("#asked").waitFor();
  for (const link of ["/#hmo=hmi&near=pasig", "/#hmo=hmi&near=pasig&map=1", "/#hmo=x&near=pasig"]) {
    await page.goto("about:blank");
    await page.goto(link);
    await expect(linked(page)).toBeVisible();
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await expectSound(page);
    await expectNothingCutOff(page);
  }
});

test("the API finds a place by what an address calls it, and nothing that is like it", async ({
  request,
}) => {
  const find = async (slug: unknown) => {
    const response = await request.post("/api/places", { data: { slug } });
    return { status: response.status(), answer: (await response.json()) as unknown };
  };
  expect(await find("cubao,quezon-city")).toMatchObject({
    status: 200,
    answer: {
      spots: [{ name: "Cubao", area: "Quezon City, Metro Manila", slug: "cubao,quezon-city" }],
    },
  });
  expect(await find("611")).toMatchObject({
    status: 200,
    answer: { spots: [{ name: TMC, area: "Pasig City, Metro Manila" }] },
  });
  expect((await find("san-fernando")).answer).toEqual({ spots: [], named: true });
  expect(await find("pasig-city")).toMatchObject({ answer: { spots: [{ slug: "pasig" }] } });
  for (const unknown of ["zzzz", "999999", "or", "near"])
    expect((await find(unknown)).answer, unknown).toEqual({ spots: [] });
  for (const wrong of [5, null, "", "here", "Cubao", 'x" OR "y', "0611", "a".repeat(201)])
    expect((await find(wrong)).status, String(wrong)).toBe(400);
});

test("while the person's own HMO is looked for, nothing says that the link is for another", async ({
  page,
}) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await page.goto("/#hmo=icare&near=pasig");
  await expect(linked(page)).toBeVisible();
  await page.route("**/api/nearby", () => undefined);
  await linked(page).getByRole("button", { name: "Use Maxicare" }).click();
  const wait = page.getByText("Finding hospitals");
  await expect(wait).toBeFocused();
  await expect(wait).toHaveAccessibleDescription("");
});

test("a slow look for the place of a link says so to someone who types another", async ({
  page,
}) => {
  await page.clock.install();
  await page.route("**/api/places", () => undefined);
  await page.goto("/#hmo=icare&near=pasig");
  await page.clock.runFor(5_000);
  await page.getByRole("button", { name: "Type a place" }).click();
  await expect(page.locator("#where-note")).toHaveText(
    "We have not found that place yet. Type another one instead.",
  );
});

test("a late answer for one link changes nothing after another is opened", async ({ page }) => {
  let answer = () => {};
  const waited = new Promise<void>((done) => (answer = done));
  await page.route("**/api/places", async (route) => {
    if (route.request().postData()?.includes("pasig")) await waited;
    await route.continue();
  });
  await page.goto("/#hmo=icare&near=pasig");
  await expect(page.getByText("Finding the place")).toBeVisible();
  await page.evaluate(() => (location.hash = "#hmo=etiqa&near=cubao,quezon-city"));
  await expect(near(page, "Cubao")).toBeVisible();
  const late = page.waitForResponse("**/api/places");
  answer();
  await late;
  await page.waitForTimeout(300);
  await asked(page, "Etiqa near Cubao");
  await expect(page).toHaveURL("/#hmo=etiqa&near=cubao,quezon-city");
});

test("a link does not take over from someone who taps before it goes on", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.permissions.query = () =>
      new Promise((done) => {
        addEventListener("allowed", () => {
          done({ state: "granted" } as PermissionStatus);
        });
      });
  });
  await page.goto("/#hmo=icare&near=here");
  await page.getByRole("button", { name: "My HMO iCare" }).click();
  await expect(page.locator("#which")).toBeVisible();
  await page.evaluate(() => dispatchEvent(new Event("allowed")));
  await page.waitForTimeout(300);
  await expect(page.locator("#which")).toBeVisible();
  await expect(page).toHaveURL("/");
});

const shared = (page: Page) => page.locator("link[rel=canonical]");

test("Nearest ER now goes to /er/ without loading a page, and Back leads home", async ({
  page,
}) => {
  await allowLocation(page, PASIG);
  const loaded: string[] = [];
  page.on("request", (one) => {
    if (one.isNavigationRequest()) loaded.push(new URL(one.url()).pathname);
  });
  await page.goto("/");
  await expect(page).toHaveTitle(/HMO/);
  const go = page.getByRole("button", { name: "Nearest ER now" });
  await go.click();
  const isEr = async () => {
    await expect(names(page)).toHaveText([PASIG_ER]);
    await expect(page).toHaveURL("/er/#near=here");
    await expect(page).toHaveTitle("ER near you: find the nearest emergency room: TarCare");
    // The share menu of some phones sends this one.
    await expect(shared(page)).toHaveAttribute("href", /\/er\/$/);
  };
  const isHome = async () => {
    await expect(startTitle(page)).toBeVisible();
    await expect(page).toHaveURL("/");
    await expect(page).toHaveTitle(/HMO/);
    await expect(shared(page)).toHaveAttribute("href", /\w\/$/);
    await expect(shared(page)).not.toHaveAttribute("href", /er/);
  };
  await isEr();
  await page.goBack();
  await isHome();
  await page.goForward();
  await isEr();
  expect(loaded).toEqual(["/"]);

  // After a refresh, the page is that of /er/, which has not the start of the other one.
  await page.reload();
  await isEr();
  await page.goBack();
  await isHome();
  await go.click();
  await isEr();
  await page.locator("#asked").click();
  await isHome();
  await page.goForward();
  await isEr();
  await page.reload();
  await isEr();
});

test("the page in Filipino keeps its own path, title and canonical, through Back and refresh", async ({
  page,
}) => {
  await countLocating(page);
  const { path, locate } = ER_PAGES.fil;
  await page.goto(path);
  const isItself = async (hash = "") => {
    await expect(page).toHaveURL(path + hash);
    await expect(page).toHaveTitle("Hanapin ang pinakamalapit na ER o ospital: TarCare");
    await expect(shared(page)).toHaveAttribute("href", `https://tarcare.com${path}`);
  };
  const isStart = async () => {
    await expect(erTitle(page, ER_PAGES.fil)).toBeVisible();
    await isItself();
  };
  const isEr = async (hash = "#near=here") => {
    await expect(names(page)).toHaveText([PASIG_ER]);
    await isItself(hash);
  };
  await isStart();
  await page.getByRole("link", { name: "Baguio" }).click();
  await asked(page, "Nearest ER near Baguio");
  await isItself("#near=baguio");
  await page.goBack();
  await isStart();
  await page.getByRole("button", { name: locate }).click();
  await isEr();
  await page.reload();
  await isEr();
  await page.goBack();
  await isStart();
  await page.goForward();
  await isEr();
  await page.getByRole("button", { name: "Show map" }).click();
  await isEr("#near=here&map=1");
  await page.goBack();
  await isEr();
  await page.evaluate(() => (location.hash = "#near=baguio"));
  await asked(page, "Nearest ER near Baguio");
  await isItself("#near=baguio");
  await page.goBack();
  await isStart();
  await page.reload();
  await isStart();
  await page.goBack();
  await isEr();
});

test("the ER page leads to itself in the other language, and Back returns", async ({ page }) => {
  await page.goto("/er/");
  const toFilipino = page.getByRole("link", { name: "Basahin sa Filipino" });
  await expect(toFilipino).toHaveAttribute("lang", "fil");
  await expect(toFilipino).toHaveAttribute("hreflang", "fil");
  await toFilipino.click();
  await expect(erTitle(page, ER_PAGES.fil)).toBeVisible();
  const toEnglish = page.getByRole("link", { name: "Read in English" });
  await expect(toEnglish).toHaveAttribute("lang", "en");
  await expect(toEnglish).toHaveAttribute("hreflang", "en");
  await toEnglish.click();
  await expect(erTitle(page)).toBeVisible();
  await page.goBack();
  await expect(erTitle(page, ER_PAGES.fil)).toBeVisible();
  await expect(page).toHaveURL(ER_PAGES.fil.path);
});

// All words on the page, also in a part that shows later, with the language they are said to be in.
const saidIn = (page: Page, lang: string) =>
  page.evaluate((wanted) => {
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const found = new Set<string>();
    while (words.nextNode()) {
      const { parentElement: around, textContent } = words.currentNode;
      if (around?.closest("[aria-hidden]")) continue;
      const text = (textContent ?? "").replace(/\s+/g, " ").trim();
      if (/\p{L}{2}/u.test(text) && around?.closest<HTMLElement>("[lang]")?.lang === wanted)
        found.add(text);
    }
    return [...found];
  }, lang);

test("on the page in Filipino, all that is in English says so to a screen reader", async ({
  page,
}) => {
  await countLocating(page);
  await page.goto("/er/");
  const english = new Set(await saidIn(page, "en"));
  await page.goto(ER_PAGES.fil.path);
  await expect(page.locator("html")).toHaveAttribute("lang", "fil");
  await expect(page.getByText("Nasa English ang mga resulta")).toBeVisible();
  const filipino = await saidIn(page, "fil");
  const same = filipino.filter((text) => english.has(text));
  expect(same.filter((text) => !/^(.* City|Manila|Caloocan|Baguio)$/.test(text))).toEqual([]);
  await page.getByRole("button", { name: ER_PAGES.fil.type }).click();
  await expect(input(page)).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveAttribute("lang", "en");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: ER_PAGES.fil.locate }).click();
  await expect(near(page, "you")).toBeFocused();
  // Nothing that the script says stands there as Filipino.
  expect(await saidIn(page, "fil")).toEqual(filipino);
});

test("Back from a new visit to /er/ leads to the ER that was found before", async ({ page }) => {
  await countLocating(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Nearest ER now" }).click();
  await expect(names(page)).toHaveText([PASIG_ER]);
  await page.locator("footer").getByRole("link", { name: "Nearest ER" }).click();
  await expect(erTitle(page)).toBeVisible();
  await page.goBack();
  await expect(names(page)).toHaveText([PASIG_ER]);
  await expect(page).toHaveURL("/er/#near=here");
});

test("an ER on the map keeps its path through Back and refresh", async ({ page }) => {
  await allowLocation(page, PASIG);
  await page.goto("/");
  await page.getByRole("button", { name: "Nearest ER now" }).click();
  await page.getByRole("button", { name: "Show map" }).click();
  await expect(page).toHaveURL("/er/#near=here&map=1");
  await page.reload();
  await expect(page.locator("#map")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#map")).toBeHidden();
  await expect(page).toHaveURL("/er/#near=here");
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("a refused location on the way to /er/ still leads back home, also after a refresh", async ({
  page,
}) => {
  await refuseLocation(page);
  for (const refresh of [false, true]) {
    await page.goto("/");
    await page.getByRole("button", { name: "Nearest ER now" }).click();
    await expect(page.locator("#where-note")).toHaveText("Location is off. Type a place instead.");
    await expect(page).toHaveURL("/er/");
    if (refresh) {
      await page.reload();
      await expect(input(page)).toBeVisible();
    }
    await input(page).fill("pasig");
    await page.locator("#spots button").first().click();
    await expect(names(page)).toHaveText([PASIG_ER]);
    await expect(page).toHaveURL("/er/#near=pasig");
    await page.goBack();
    await expect(startTitle(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "My place Pasig" })).toBeVisible();
    await expect(page).toHaveURL("/");
  }
});

test("the address of /er/ changed by hand while the other page shows it opens anew", async ({
  page,
}) => {
  await allowLocation(page, PASIG);
  await page.goto("/");
  await page.getByRole("button", { name: "Nearest ER now" }).click();
  await expect(names(page)).toHaveText([PASIG_ER]);
  await page.evaluate(() => (location.hash = "#near=baguio"));
  await asked(page, "Nearest ER near Baguio");
  await expect(page).toHaveURL("/er/#near=baguio");
  await page.goBack();
  await expect(erTitle(page)).toBeVisible();
});

test("on /er/, a place that we do not know is said, and does not become another", async ({
  page,
}) => {
  await allowLocation(page, PASIG);
  await page.goto("/er/#near=atlantis");
  await expect(page.locator("#where-note")).toHaveText(
    "We do not know the place in this link. Type a place instead.",
  );
  await expect(page).toHaveURL("/er/");
  await page.keyboard.press("Escape");
  await expect(erTitle(page)).toBeVisible();
  await expect(linkSays(page)).toHaveText("We do not know the place in this link.");
  await expect(names(page)).toHaveCount(0);
  await expectSound(page);

  await page.goto("/er/#near=san-fernando");
  await expect(page.getByText("Which San Fernando do you mean?")).toBeVisible();
  await expect(input(page)).toHaveValue("San Fernando");
});

test("each city on /er/ leads to its nearest ER, and one Back returns", async ({ page }) => {
  await page.goto("/er/");
  const cities = page.locator(".cities a[href*='#']");
  const all = await cities.allTextContents();
  expect(all.length).toBeGreaterThan(3);
  for (const city of all) {
    await page.locator(".cities").getByRole("link", { name: city, exact: true }).click();
    await asked(page, `Nearest ER near ${city}`);
    await expect(names(page)).toHaveCount(1);
    await expect(page.locator("#places")).toContainText(/Level [123]/);
    await page.goBack();
    await expect(erTitle(page)).toBeVisible();
  }
  await page
    .locator(".cities")
    .getByRole("link", { name: all[0] ?? "" })
    .click();
  await expect(names(page)).toHaveCount(1);
  await page.goBack();
  await expect(erTitle(page)).toBeVisible();
  // Not to one more start of the same page.
  await page.goBack();
  await expect(page).toHaveURL("about:blank");
});

test("a short link never leads off the site, whatever comes after it", async ({
  request,
  baseURL,
}) => {
  const here = new URL(baseURL ?? "").origin;
  for (const path of [
    "/h/abc",
    "/h/%2F%2Fevil.example",
    "/h/%5C%5Cevil.example/",
    "/h/@evil.example",
    "/h/https:evil.example",
    "/h//evil.example",
    "/h/1/2",
    "//evil.example",
    "//evil.example/",
    "//evil.example/map",
    "//evil.example/h/652",
    "/map/?to=//evil.example",
  ]) {
    // As a whole address, or "//" would be read as another site here already.
    const response = await request.get(here + path, { maxRedirects: 0 });
    const { location = "/" } = response.headers();
    expect([301, 302, 404], path).toContain(response.status());
    expect(new URL(location, here).origin, path).toBe(here);
    if (path.startsWith("/h/")) expect((await request.get(here + path)).status(), path).toBe(404);
  }
  for (const [path, status, to] of [
    ["/h/652", 301, "/hospitals/652/"],
    ["/map", 302, "/#near=here&map=1"],
  ] as const) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(status);
    expect(response.headers().location).toBe(to);
  }
});
