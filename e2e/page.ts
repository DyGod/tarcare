import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type BrowserContext, type Page } from "@playwright/test";

export const PASIG = { latitude: 14.5605, longitude: 121.0765 };
// The closest hospital to it. A corrected position in data/place-edits.json can change this.
export const PASIG_ER = "Prime Hospital and Medical Center - Pasig";

export async function allowLocation(
  page: Page,
  geolocation: { latitude: number; longitude: number },
) {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation(geolocation);
}

export const neverLocate = (page: Page) =>
  page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = () => undefined;
  });

// 1 is a person or browser that says no, and 2 is a phone that cannot tell where it is.
export const refuseLocation = (page: Page, code: 1 | 2 = 1) =>
  page.addInitScript((why) => {
    navigator.geolocation.getCurrentPosition = (_, fail) => {
      fail?.({ code: why, message: "" } as GeolocationPositionError);
    };
  }, code);

// Makes each test someone on another network, so that the limit of one does not stop the next.
export const ownNetwork = () => ({ "CF-Connecting-IP": `test-${randomUUID()}` });
export const useOwnNetwork = ({ context }: { context: BrowserContext }) =>
  context.setExtraHTTPHeaders(ownNetwork());

// The server takes no report from someone who was faster than a person can be.
export const readTheForm = (page: Page) =>
  page.waitForFunction(() => performance.now() > 2_100, null, { polling: 100 });

export const filesOnPhone = (page: Page) =>
  page.evaluate(async () => {
    const files = [];
    for (const name of await caches.keys())
      for (const { url } of await (await caches.open(name)).keys())
        files.push(new URL(url).pathname);
    return files;
  });

// Answers the first question of a new visit. The second one, the place, then opens by itself.
export async function chooseHmo(page: Page, hmo = "Maxicare") {
  await page.goto("/");
  await page.getByRole("button", { name: "Show hospitals" }).click();
  await page.locator("#which").getByRole("button", { name: hmo }).click();
}

// The sheet to type a place.
export const box = (page: Page) => page.getByRole("textbox", { name: "Type a place" });
export const spots = (page: Page) => page.locator("#spots button");

export const openSheet = async (page: Page) => {
  await chooseHmo(page);
  await expect(page.getByRole("heading", { name: "Where are you?" })).toBeFocused();
};
export async function type(page: Page, text: string) {
  await openSheet(page);
  await box(page).fill(text);
}

export const showHospitals = (page: Page) =>
  page.getByRole("button", { name: "Show hospitals" }).click();

// Someone who picked an HMO on an earlier visit and allows their location. Both answers are then there.
export async function comeToStart(page: Page, at = PASIG, hmo = "maxicare") {
  await allowLocation(page, at);
  await page.addInitScript((id) => {
    localStorage.setItem("hmo", id);
  }, hmo);
  await page.goto("/");
}

// The same person, who goes on to the results.
export async function comeBack(page: Page, at = PASIG, hmo = "maxicare") {
  await comeToStart(page, at, hmo);
  await expect(page.locator("#my-place.filled")).toBeVisible();
  await showHospitals(page);
}

export const useMyLocation = (page: Page) =>
  page.getByRole("button", { name: "Use my location" }).click();

export const near = (page: Page, place: string) =>
  page.getByRole("heading", { name: `Near ${place}`, exact: true });

export const startTitle = (page: Page) =>
  page.getByRole("heading", { name: "Find HMO accredited hospitals near you" });

// The main heading of the screen that shows. Playwright takes the level of a heading from its tag alone,
// and not from `aria-level` as browsers do.
export const mainHeading = (page: Page) =>
  page.locator("h1:not([aria-level]), :is(h1, h2, h3)[aria-level='1']").filter({ visible: true });

// The page for the nearest ER in each language, with the words that the tests look for.
export const ER_PAGES = {
  en: {
    path: "/er/",
    heading: "Find the nearest ER (emergency room)",
    locate: "Use my location",
    type: "Type a place",
    says: [
      "If a life is at risk, go to the nearest ER first. Do not wait for this site.",
      "Level 3 hospitals can treat the most, and Level 1 the least.",
      "An infirmary is smaller and may not have an ER",
    ],
    needs: "TarCare needs JavaScript to find hospitals near you.",
    maps: "Search Google Maps",
    all: "See all hospitals and the HMOs they list",
  },
  fil: {
    path: "/pinakamalapit-na-er/",
    heading: "Hanapin ang pinakamalapit na ER",
    locate: "Gamitin ang lokasyon ko",
    type: "Mag-type ng lugar",
    says: [
      "Kung nasa panganib ang buhay, pumunta agad sa pinakamalapit na ER. Huwag nang hintayin ang site na ito.",
      "Pinakamarami ang kayang gamutin sa Level 3, at pinakakaunti sa Level 1.",
      "Mas maliit ang infirmary at baka wala itong ER",
    ],
    needs:
      "Kailangan ng TarCare ng JavaScript para mahanap ang mga ospital na malapit sa inyo. Nasa English ang iba pang bahagi ng TarCare.",
    maps: "Maghanap sa Google Maps",
    all: "Tingnan ang lahat ng ospital at ang mga HMO na nasa listahan nila",
  },
};

export const erTitle = (page: Page, { heading } = ER_PAGES.en) =>
  page.getByRole("heading", { name: heading, exact: true });

// Counts how often the page asks where the phone is, for someone who has not said yes or no before.
export async function countLocating(page: Page) {
  let count = 0;
  await page.exposeFunction("locating", () => (count += 1));
  await page.addInitScript(() => {
    navigator.permissions.query = () => Promise.resolve({ state: "prompt" } as PermissionStatus);
    navigator.geolocation.getCurrentPosition = (found) => {
      void (window as unknown as { locating: () => Promise<void> }).locating();
      found({ coords: { latitude: 14.5605, longitude: 121.0765 } } as GeolocationPosition);
    };
  });
  return () => count;
}

// What a server or someone on the way could read of each request: its address, without what comes after
// the #, and where it came from.
export function watchRequests(page: Page) {
  const seen: string[] = [];
  page.on("request", (request) => {
    const [address = ""] = request.url().split("#");
    seen.push(address, request.headers().referer ?? "");
  });
  return seen;
}

// Every address the page asks for or shows, to prove what is never in one.
export function watchAddresses(page: Page) {
  const seen: string[] = [];
  page.on("request", (request) => seen.push(request.url()));
  page.on("framenavigated", (frame) => seen.push(frame.url()));
  return async () => [
    ...seen,
    page.url(),
    ...(await page
      .locator("a[href]")
      .evaluateAll((all) =>
        all.flatMap((one) => (one instanceof HTMLAnchorElement ? one.href : [])),
      )),
  ];
}

// No accessibility failures, and nothing wider than the screen.
export async function expectSound(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

export async function expectNothingCutOff(page: Page) {
  const cutOff = await page
    .locator(
      ".act:visible, .pick:visible, .asked:visible, .band:visible, .sheet button:visible, .sheet select:visible",
    )
    .evaluateAll((all) =>
      all.filter((one) => one.scrollWidth > one.clientWidth).map(({ textContent }) => textContent),
    );
  expect(cutOff).toEqual([]);
}

// As it is, and with large text on the smallest screen.
export async function expectSoundAtAnySize(page: Page) {
  await expectSound(page);
  const size = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await expectSound(page);
  await expectNothingCutOff(page);
  if (size) await page.setViewportSize(size);
}
