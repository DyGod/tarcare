import { execFileSync } from "node:child_process";
import {
  cpSync,
  globSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  allowLocation,
  chooseHmo,
  comeBack,
  ER_PAGES,
  erTitle,
  expectNothingCutOff,
  expectSound,
  filesOnPhone,
  near,
  neverLocate,
  PASIG,
  PASIG_ER,
  refuseLocation,
  showHospitals,
  startTitle,
  useMyLocation,
  useOwnNetwork,
} from "./page.ts";

test.beforeEach(useOwnNetwork);

const bar = (page: Page) => page.locator("#saved");
const again = (page: Page) => page.getByRole("button", { name: "Try again" });
const title = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const OLD_HERE = "Maxicare near where you were";
// Until the site is on the phone.
const kept = (page: Page) => page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
// What the phone keeps, in this tab too. A report from a card also passes something on.
const everythingKept = (page: Page) =>
  page.evaluate(() => {
    document.querySelector<HTMLElement>("[data-report]")?.addEventListener("click", (event) => {
      event.preventDefault();
    });
    document.querySelector<HTMLElement>("[data-report]")?.click();
    return JSON.stringify([localStorage, sessionStorage, history.state]).replaceAll("\\", "");
  });

async function searchThenLoseSignal(page: Page) {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await kept(page);
  await page.context().setOffline(true);
}

test("without a signal, opening and refreshing show the last results, when and for what", async ({
  page,
}) => {
  await searchThenLoseSignal(page);
  const comeAgain = async () => {
    await page.goto("/");
    await showHospitals(page);
  };
  for (const open of [comeAgain, () => page.reload()]) {
    await open();
    await expect(title(page, OLD_HERE)).toBeFocused();
    await expect(bar(page)).toContainText(
      /^\s*No connection\. These are the last results saved on this phone\. Saved \d+ \w+, \d+:\d\d\s[ap]m\./,
    );
    await expect(page.locator("#saved-other")).toBeHidden();
  }
  await expect(title(page, OLD_HERE)).toHaveAccessibleDescription(/^No connection\..+nearest ER/);
  await expect(page.getByText("Distances are from where you were then.")).toBeVisible();
  const er = page.locator("#risk");
  await expect(er).toContainText(
    /Prime Hospital and Medical Center - Pasig, about \d\skm from where you were\./,
  );
  await expect(er.getByRole("link", { name: `Call ${PASIG_ER}` })).toHaveAttribute("href", /^tel:/);
  expect(
    await page
      .locator("#places")
      .getByRole("link", { name: /^Call / })
      .count(),
  ).toBeGreaterThan(3);
  await expect(bar(page).getByRole("link", { name: "Search Google Maps" })).toBeVisible();
  await expectSound(page);

  await page.context().setOffline(false);
  await page.keyboard.press("Shift+Tab");
  await again(page).press("Enter");
  await expect(near(page, "you")).toBeFocused();
  await expect(bar(page)).toBeHidden();
});

test("the position is not kept, and the API is not in the saved site", async ({ page }) => {
  await searchThenLoseSignal(page);
  const all = await everythingKept(page);
  expect(all).toContain(PASIG_ER);
  expect(all).not.toMatch(/14\.5605|121\.0765/);
  // Any distance is a whole number. tools/database/last.test.ts proves what that hides.
  const distances = [...all.matchAll(/"km":([^,}]+)/g)].map(([, km]) => Number(km));
  expect(distances.length).toBeGreaterThan(5);
  expect(distances.filter((km) => !Number.isInteger(km))).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify([history.state, sessionStorage]))).not.toMatch(
    /"(km|lat|lon)"/,
  );
  const files = await filesOnPhone(page);
  expect(files).toEqual(
    expect.arrayContaining(["/", "/er/", "/pinakamalapit-na-er/", "/report/", "/terms/"]),
  );
  expect(
    files.filter(
      (file) => !/^\/(_astro\/.+|er\/|pinakamalapit-na-er\/|report\/|terms\/)?$/.test(file),
    ),
  ).toEqual([]);
});

test("saved results for another HMO or place are not passed off as the answer", async ({
  page,
}) => {
  await searchThenLoseSignal(page);
  await page.goto("/");
  await page.getByRole("button", { name: /^My HMO/ }).click();
  await page.locator("#which").getByRole("button", { name: "PhilCare" }).click();
  await showHospitals(page);
  await expect(title(page, OLD_HERE)).toBeVisible();
  await expect(bar(page)).toContainText(
    "You asked for PhilCare near you. Nothing is saved for that.",
  );
  await expect(page.locator("#asked")).toContainText("Maxicare near where you were");
  await expectSound(page);

  // The nearest ER is in every answer.
  await page.locator("#asked").click();
  await page.getByRole("button", { name: "Nearest ER now" }).click();
  await expect(title(page, "Nearest ER near where you were")).toBeFocused();
  await expect(page.locator("#places > li")).toHaveCount(1);
  await expect(page.locator("#places")).toContainText(PASIG_ER);
  await expect(page.locator("#places")).not.toContainText("Checked");
  await expect(page.locator("#saved-other")).toBeHidden();
  await expectSound(page);
});

test("a typed place keeps its name, and the last results open from the place sheet", async ({
  page,
}) => {
  await chooseHmo(page);
  const box = page.getByRole("textbox", { name: "Type a place" });
  await box.fill("cubao");
  await page.locator("#spots button").first().click();
  await expect(near(page, "Cubao")).toBeVisible();
  await kept(page);
  await page.context().setOffline(true);
  await page.reload();
  await expect(title(page, "Maxicare near Cubao")).toBeFocused();
  await expect(page.locator("#saved-other")).toBeHidden();

  // On a new visit no place can be found, because that needs a signal too.
  await page.goto("/");
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await box.fill("davao");
  const last = page.locator("#where").getByRole("button", { name: "Show the last results" });
  await expect(last).toBeVisible();
  await expectSound(page);
  await last.press("Enter");
  await expect(title(page, "Maxicare near Cubao")).toBeFocused();
  await expect(bar(page)).toContainText(
    "You asked for Maxicare near davao. Nothing is saved for that.",
  );
  await again(page).click();
  await expect(box).toHaveValue("davao");
  await expect(last).toBeVisible();
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
});

test("when the phone cannot be found and has no signal, the last results still show", async ({
  page,
}) => {
  await searchThenLoseSignal(page);
  await refuseLocation(page, 2);
  await page.goto("/");
  await showHospitals(page);
  await expect(title(page, OLD_HERE)).toBeVisible();
});

test("a link opens without a signal too, and says what the last results are for", async ({
  page,
}) => {
  await searchThenLoseSignal(page);
  await page.goto("about:blank");
  await page.goto("/#hmo=philcare&near=cubao,quezon-city");
  await expect(title(page, OLD_HERE)).toBeFocused();
  await expect(bar(page)).toContainText(
    "You asked for PhilCare near Cubao, Quezon City. Nothing is saved for that.",
  );
  // It stays, so that they can try again later or send it on.
  await expect(page).toHaveURL("/#hmo=philcare&near=cubao,quezon-city");
  await page.context().setOffline(false);
  await again(page).click();
  await expect(near(page, "Cubao")).toBeVisible();
});

for (const one of Object.values(ER_PAGES)) {
  const { path } = one;
  test(`${path} opens without a signal, and shows the ER of the last results`, async ({ page }) => {
    await searchThenLoseSignal(page);
    const er = title(page, "Nearest ER near where you were");
    for (const address of [path, path.slice(0, -1), `${path}#near=here`]) {
      await page.goto(address);
      await expect(er).toBeFocused();
      await expect(page.locator("#places h3")).toHaveText([PASIG_ER]);
      await expect(page.locator("#saved-other")).toBeHidden();
      await expect(page).toHaveURL(`${path}#near=here`);
    }
    await page.goto(`${path}#near=cubao,quezon-city`);
    await expect(er).toBeVisible();
    await expect(bar(page)).toContainText("You asked for the nearest ER near Cubao, Quezon City.");
    // Without a location, the start offers it. It is about the ER there, and not about the HMO.
    await page.context().clearPermissions();
    await page.goto(path);
    await expect(erTitle(page, one)).toBeVisible();
    await expect(page.locator("#offer")).toContainText("Nearest ER near where you were");
    await expectSound(page);
    await page.getByRole("button", { name: "Show the last results" }).click();
    await expect(er).toBeFocused();
    await expect(page.locator("#places > li")).toHaveCount(1);
    await page.goBack();
    await expect(erTitle(page, one)).toBeFocused();
  });
}

test("without a signal, Back and refresh work between the start and /er/", async ({ page }) => {
  await searchThenLoseSignal(page);
  await page.goto("/");
  await expect(startTitle(page)).toBeVisible();
  await page.getByRole("button", { name: "Nearest ER now" }).click();
  const er = title(page, "Nearest ER near where you were");
  await expect(er).toBeVisible();
  await page.reload();
  await expect(er).toBeVisible();
  await page.goBack();
  await expect(startTitle(page)).toBeVisible();
  await expect(page).toHaveURL("/");
  await page.goForward();
  await expect(er).toBeVisible();
  await expect(page).toHaveURL("/er/#near=here");
});

test("last results that were cleared in another tab are no longer offered", async ({ page }) => {
  await searchThenLoseSignal(page);
  await page.context().clearPermissions();
  await page.goto("/");
  const show = page.getByRole("button", { name: "Show the last results" });
  await expect(show).toBeVisible();
  await page.evaluate(() => {
    localStorage.removeItem("last");
  });
  await show.press("Enter");
  await expect(show).toBeHidden();
  await expect(startTitle(page)).toBeFocused();
});

test("our own fault also shows the last results, and does not blame the signal", async ({
  page,
}) => {
  await comeBack(page);
  await expect(near(page, "you")).toBeVisible();
  await page.route("**/api/nearby", (route) => route.fulfill({ status: 500, body: "Down" }));
  await page.goto("/");
  await showHospitals(page);
  await expect(title(page, OLD_HERE)).toBeVisible();
  await expect(bar(page)).toContainText("Something went wrong. These are the last results");
});

for (const [what, broken] of Object.entries({
  nothing: null,
  "half a file": '{"at":"2026-12-22T1',
  "data from another version": '{"at":"2026-12-22T13:40:00Z","hmo":"maxicare","places":[]}',
}))
  test(`with ${what} saved, it still explains and offers the next step`, async ({ page }) => {
    await searchThenLoseSignal(page);
    await page.evaluate((value) => {
      if (value === null) localStorage.removeItem("last");
      else localStorage.setItem("last", value);
    }, broken);
    await page.goto("/");
    await showHospitals(page);
    await expect(title(page, "No connection")).toBeFocused();
    await expect(again(page)).toBeVisible();
    await expect(page.getByRole("link", { name: "Search Google Maps" })).toBeVisible();
    await expect(bar(page)).toBeHidden();
  });

test("with storage full or blocked, a search works, and no signal is explained", async ({
  page,
}) => {
  await allowLocation(page, PASIG);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(near(page, "you")).toBeVisible();
  await kept(page);
  await page.context().setOffline(true);
  await page.reload();
  await expect(title(page, "No connection")).toBeFocused();
});

test("the start says that there is no signal, and offers the last results", async ({ page }) => {
  await searchThenLoseSignal(page);
  await page.context().clearPermissions();
  await page.goto("/");
  await expect(startTitle(page)).toBeVisible();
  await expect(page.locator("#offer")).toContainText(
    /No connection\. Your last results are saved on this phone: Maxicare near where you were, \d+ \w+, /,
  );
  await expectSound(page);
  await page.getByRole("button", { name: "Show the last results" }).press("Enter");
  await expect(title(page, OLD_HERE)).toBeFocused();
  await expect(page.locator("#saved-other")).toBeHidden();
  await page.goBack();
  await expect(startTitle(page)).toBeFocused();
  await page.goForward();
  await page.context().setOffline(false);
  await page.reload();
  await expect(startTitle(page)).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator("#offer")).toBeHidden();
});

for (const [what, waitsFor] of [
  ["for the phone to be found", "Still finding you."],
  ["for an answer", "Still looking."],
] as const)
  test(`after 5 seconds of waiting ${what}, the last results come first`, async ({ page }) => {
    await comeBack(page);
    await expect(near(page, "you")).toBeVisible();
    await page.clock.install();
    if (what === "for an answer") await page.route("**/api/nearby", () => undefined);
    else await neverLocate(page);
    await page.goto("/");
    await showHospitals(page);
    await expect(page.locator("#wait")).toBeVisible();
    await expect(page.locator("#wait-last")).toBeHidden();
    await page.waitForTimeout(300);
    await page.clock.runFor(5_000);
    await expect(page.getByText(waitsFor)).toBeVisible();
    await expect(
      page.locator("#wait").locator("button, a").filter({ visible: true }).first(),
    ).toHaveText("Show the last results");
    await expectSound(page);
    await page.getByRole("button", { name: "Show the last results" }).click();
    await expect(title(page, OLD_HERE)).toBeFocused();
    await expect(bar(page)).toContainText("Still waiting. These are the last results");
  });

test("without last results, refusing the location leads to typing without a check first", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.method()));
  await page.context().clearPermissions();
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(page.getByText("Location is off. Type a place instead.")).toBeVisible();
  expect(asked).not.toContain("HEAD");
});

async function searchThenClear(page: Page) {
  await allowLocation(page, PASIG);
  await chooseHmo(page);
  await useMyLocation(page);
  await expect(near(page, "you")).toBeVisible();
  await page.goto("/terms/");
  await page.getByRole("button", { name: "Clear my HMO and last results" }).click();
}
async function expectOnlyANewChoiceSaved(page: Page) {
  const last = () => page.evaluate(() => localStorage.getItem("last"));
  await page.goBack();
  await page.reload();
  await expect(near(page, "you")).toBeVisible();
  expect(await last()).toBeNull();
  await page.locator("#asked").click();
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await expect(near(page, "you")).toBeVisible();
  expect(await last()).not.toBeNull();
}

test("after clearing, going back saves nothing, and a new choice does", async ({ page }) => {
  await searchThenClear(page);
  await expectOnlyANewChoiceSaved(page);
});

test("a clock that was ahead when they cleared does not stop later choices", async ({ page }) => {
  await page.clock.setFixedTime("2030-01-01T00:00:00Z");
  await searchThenClear(page);
  await page.clock.setFixedTime("2026-12-24T00:00:00Z");
  await expectOnlyANewChoiceSaved(page);
});

test("the terms say what is kept, and clear it", async ({ page }) => {
  await searchThenLoseSignal(page);
  await page.goto("/terms/");
  await expect(title(page, "What stays on this phone")).toBeVisible();
  await expectSound(page);
  await page.getByRole("button", { name: "Clear my HMO and last results" }).press("Enter");
  await expect(page.getByRole("status")).toContainText("Cleared.");
  expect(
    await page.evaluate(() => ["hmo", "last"].map((key) => localStorage.getItem(key))),
  ).toEqual([null, null]);
  await expectSound(page);
});

test("saved results fit a small screen with text at twice the size", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await searchThenLoseSignal(page);
  await page.goto("/");
  await showHospitals(page);
  await expect(title(page, OLD_HERE)).toBeVisible();
  for (const size of ["150%", "200%"]) {
    await page.evaluate((text) => (document.documentElement.style.fontSize = text), size);
    await expectNothingCutOff(page);
    const text = await bar(page).locator("p").first().boundingBox();
    expect(text?.width).toBeGreaterThan(150);
    await expectSound(page);
  }
});

test("a missing file is not kept as missing", async ({ request }) => {
  const headers = (await request.get("/_astro/not-there-yet.js")).headers();
  expect(headers["cache-control"]).toBe("no-store");
});

// A copy of the built site on a server that can lose its signal, be slow, or get a new version.
const deployed = test.extend<{ site: Site }>({
  site: async ({ baseURL }, use) => {
    const folder = mkdtempSync(join(tmpdir(), "site-"));
    const old = join(folder, "old");
    cpSync("dist", old, { recursive: true });
    const site: Site = {
      url: "",
      folder,
      files: old,
      down: false,
      slow: 0,
      half: false,
      fault: false,
      missing: null,
      asked: [],
    };
    const types: Record<string, string> = {
      ".html": "text/html",
      ".js": "text/javascript",
      ".css": "text/css",
      ".woff2": "font/woff2",
      ".png": "image/png",
      ".svg": "image/svg+xml",
    };
    const server = createServer((request, response) => {
      void (async () => {
        const path = new URL(request.url ?? "", "http://site").pathname;
        if (site.down) return request.destroy();
        site.asked.push(path);
        if (path.startsWith("/api/")) {
          const chunks: Buffer[] = [];
          for await (const chunk of request) chunks.push(chunk as Buffer);
          const answer = await fetch(new URL(path, baseURL), {
            method: "POST",
            body: Buffer.concat(chunks),
          });
          return response.writeHead(answer.status).end(await answer.text());
        }
        const file = path.endsWith("/") ? `${path}index.html` : path;
        if (extname(file) === ".html") await new Promise((done) => setTimeout(done, site.slow));
        if (site.fault && extname(file) === ".html") return response.writeHead(503).end();
        try {
          if (site.missing?.test(path)) throw new Error("Not there yet");
          const body = readFileSync(join(site.files, file));
          if (site.half && extname(file) === ".html") {
            response.writeHead(200, { "Content-Type": "text/html", "Content-Length": body.length });
            return response.write(body.subarray(0, 400));
          }
          return response
            .writeHead(200, { "Content-Type": types[extname(file)], "Cache-Control": "no-cache" })
            .end(body);
        } catch {
          return response.writeHead(404, { "Cache-Control": "no-store" }).end();
        }
      })();
    });
    await new Promise<void>((done) => server.listen(0, done));
    site.url = `http://localhost:${(server.address() as AddressInfo).port}/`;
    await use(site);
    server.closeAllConnections();
    server.close();
    rmSync(folder, { recursive: true });
  },
});
interface Site {
  url: string;
  folder: string;
  files: string;
  down: boolean;
  slow: number;
  // Pages stop halfway, as when the signal dies.
  half: boolean;
  // Pages answer that something went wrong.
  fault: boolean;
  missing: RegExp | null;
  asked: string[];
}

const renamed = (text: string) =>
  text.replace(/\.([\w-]{8})\.(js|css|woff2|png|svg)/g, ".new-$1.$2");
// The same site with other words, and mostly other file names, as after a deploy.
function newVersion({ folder, files }: Site, names: "same" | "other" = "other") {
  const next = join(folder, "new");
  cpSync(files, next, { recursive: true });
  for (const file of globSync("**/*.{html,js,css}", { cwd: next })) {
    const text = readFileSync(join(next, file), "utf8")
      // The version and the marks in the pages.
      .replace(/\b[0-9a-f]{16}\b/g, "new-$&")
      .replaceAll("Find HMO accredited hospitals near you", "New: find HMO accredited hospitals");
    writeFileSync(join(next, file), names === "same" ? text : renamed(text));
  }
  if (names === "same") return next;
  for (const file of globSync("_astro/*", { cwd: next }))
    renameSync(join(next, file), join(next, file.replace(/\.([\w-]{8})\.(\w+)$/, ".new-$1.$2")));
  return next;
}
const isNew = (page: Page) => expect(page.getByRole("heading", { name: /^New: / })).toBeVisible();
const isOld = (page: Page) => expect(startTitle(page)).toBeVisible();
// The buttons work, so the script is there and fits the page.
async function expectAlive(page: Page) {
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await expect(page.getByRole("dialog", { name: "Which HMO?" })).toBeVisible();
}
const versions = (page: Page) => page.evaluate(() => caches.keys());
async function expectNewKept(page: Page) {
  const isKept = () =>
    page.evaluate(async () => {
      const next = (await caches.keys()).find((name) => name.startsWith("new-"));
      return Boolean(next && (await caches.match("/", { cacheName: next })));
    });
  await expect.poll(isKept, { timeout: 15_000 }).toBe(true);
  // Then it takes over from the old one.
  await page.waitForTimeout(500);
}

deployed(
  "while a script is not there yet, the page says so and offers a way on",
  async ({ page, site }) => {
    await page.goto(site.url);
    await kept(page);
    site.files = newVersion(site);
    site.missing = /\.new-.+\.js$/;
    for (const [address, other] of [
      ["", "Search Google Maps"],
      ["report/", "support@tarcare.com"],
    ] as const) {
      await page.goto(site.url + address);
      await expect(page.getByText("This page did not start.")).toBeVisible({ timeout: 8_000 });
      await expect(page.locator(".unstarted").getByRole("link", { name: other })).toBeVisible();
      await expect(page.getByRole("button", { name: /Show hospitals|Send update/ })).toBeHidden();
      await expectSound(page);
    }
    // The saved site is still the whole old one.
    site.down = true;
    await page.goto(site.url);
    await isOld(page);
    await expectAlive(page);

    site.down = false;
    await page.goto(site.url);
    await isNew(page);
    site.missing = null;
    await page.getByRole("link", { name: "Load it again" }).click({ timeout: 8_000 });
    await expectAlive(page);
    await expect(page.getByText("This page did not start.")).toBeHidden();
  },
);

deployed.describe("on any screen", () => {
  // One of these builds the site, and two builds at once break each other.
  deployed.skip(({ viewport }) => (viewport?.width ?? 0) > 1_000, "The phone has done it.");

  deployed(
    "a deploy shows on the next visit, and then also without a signal",
    async ({ page, site }) => {
      await page.goto(site.url);
      await kept(page);
      site.files = newVersion(site);
      await page.goto(site.url);
      await isNew(page);
      await expectAlive(page);
      await expectNewKept(page);
      site.down = true;
      await page.goto(site.url);
      await isNew(page);
      await expectAlive(page);
      await page.goto(`${site.url}report`);
      await expect(page.getByRole("heading", { name: "Suggest an update" })).toBeVisible();
    },
  );

  deployed(
    "a very slow signal opens the saved page, and the next version still comes",
    async ({ page, site }) => {
      await page.goto(site.url);
      await kept(page);
      site.files = newVersion(site);
      site.slow = 4_500;
      await page.goto(site.url, { timeout: 4_000 });
      await isOld(page);
      await expectAlive(page);
      await expectNewKept(page);
      await page.goto(site.url, { timeout: 5_000 });
      await isNew(page);
      await expectAlive(page);
    },
  );

  for (const [what, names] of [
    ["and files", "other"],
    ["only", "same"],
  ] as const)
    deployed(
      `after a deploy that changes words ${what}, an old page is not saved as the new one`,
      async ({ page, site }) => {
        await page.goto(site.url);
        await kept(page);
        const next = newVersion(site, names);
        // The service worker is new, and the pages are still old.
        cpSync(join(next, "sw.js"), join(site.files, "sw.js"));
        cpSync(join(next, "_astro"), join(site.files, "_astro"), { recursive: true });
        site.asked = [];
        await page.goto(site.url);
        await expect.poll(() => site.asked.filter((path) => path === "/report/").length).toBe(1);
        await page.waitForTimeout(500);
        expect((await versions(page)).filter((one) => one.startsWith("new-"))).toEqual([]);
        site.down = true;
        await page.goto(site.url);
        await isOld(page);
        await expectAlive(page);
      },
    );

  deployed(
    "a fault of the server opens the saved page, and a fault of the storage does not matter",
    async ({ page, site }) => {
      await page.goto(site.url);
      await kept(page);
      site.fault = true;
      await page.goto(site.url);
      await isOld(page);
      await expectAlive(page);

      site.fault = false;
      const worker = join(site.files, "sw.js");
      const broken = 'caches.match = () => Promise.reject(new Error("Broken"));\n';
      writeFileSync(
        worker,
        broken + readFileSync(worker, "utf8").replace(/\b[0-9a-f]{16}\b/, "next"),
      );
      await page.goto(site.url);
      await expect
        .poll(async () => (await versions(page)).includes("next"), { timeout: 15_000 })
        .toBe(true);
      await page.waitForTimeout(500);
      site.asked = [];
      await page.goto(site.url);
      await isOld(page);
      await expectAlive(page);
      expect(site.asked).toContain("/");
    },
  );

  deployed(
    "a tab that is still open on the version before keeps its files",
    async ({ page, site }) => {
      await page.goto(site.url);
      await kept(page);
      const open = await page.context().newPage();
      await open.goto(site.url);
      site.files = newVersion(site);
      await page.goto(site.url);
      await expectNewKept(page);
      const file = await open.locator("script[src^='/_astro/']").first().getAttribute("src");
      expect(await open.evaluate(async (src) => (await fetch(src ?? "")).status, file)).toBe(200);
    },
  );

  deployed(
    "a signal that dies halfway through a page opens the saved one",
    async ({ page, site }) => {
      await page.goto(site.url);
      await kept(page);
      site.files = newVersion(site);
      site.half = true;
      await page.goto(site.url, { timeout: 5_000 });
      await isOld(page);
      await expectAlive(page);
    },
  );

  deployed("one deploy switches saving off for everyone", async ({ page, site }) => {
    await page.goto(site.url);
    await kept(page);
    const off = join(site.folder, "off");
    execFileSync("pnpm", ["exec", "astro", "build", "--outDir", off], {
      env: { ...process.env, OFFLINE: "off" },
      stdio: "ignore",
    });
    site.files = off;
    await page.goto(site.url);
    await expect.poll(() => versions(page)).toEqual([]);
    await expect
      .poll(() =>
        page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
      )
      .toBe(0);
    await page.goto(site.url);
    await expectAlive(page);
  });
});
