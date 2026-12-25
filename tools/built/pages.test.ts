// The checks of "Found by search" in docs/scorecard.md that a tool can make, over every page in
// dist. Run it after a build, with the same LISTINGS.
import { existsSync, globSync, readFileSync, statSync } from "node:fs";
import { expect, test } from "vitest";
import { hospitals, listings } from "../../src/data/hospitals.ts";
import { LOOK, pictureFor } from "../../src/data/pictures.ts";
import { HMOS, hmoOf } from "../../src/rules/hmos.ts";
import { directionsTo, kindOf, pageOf, shortLinkOf, sourceOf } from "../../src/rules/hospital.ts";
import { formatDay } from "../../src/rules/listings.ts";
import { builtFrom, BUILT_FROM, type BuiltFrom } from "./data.ts";
import { filesOf } from "./files.ts";

const SITE = "https://tarcare.com";
const dist = new URL("../../dist/", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, dist), "utf8");

const SIGNS: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };
const plain = (html: string) =>
  html.replace(/&(amp|lt|gt|quot|#39);/g, (_, sign: string) => SIGNS[sign] ?? "");
const all = (html: string, pattern: RegExp) =>
  [...html.matchAll(pattern)].map(([, found = ""]) => plain(found));

interface Page {
  html: string;
  title: string[];
  description: string[];
  canonical: string[];
  // What a person can read, without a script.
  text: string;
  links: string[];
  data: Record<string, unknown>[];
}
const pages = new Map<string, Page>(
  globSync("**/*.html", { cwd: dist }).map((file) => {
    const html = read(file);
    const main = /<main[^]*<\/main>/.exec(html)?.[0] ?? "";
    return [
      `/${file.replace(/index\.html$/, "")}`,
      {
        html,
        title: all(html, /<title>([^<]*)<\/title>/g),
        description: all(html, /<meta name="description" content="([^"]*)"/g),
        canonical: all(html, /<link rel="canonical" href="([^"]*)"/g),
        text: plain(
          main
            .replace(/<script[^]*?<\/script>/g, "")
            .replace(/<[^>]*>/g, " ")
            .replace(/\s+/g, " "),
        ),
        links: all(html, /<a [^>]*?href="([^"]*)"/g),
        data: all(html, /<script type="application\/ld\+json">([^<]*)<\/script>/g).map(
          (text) => JSON.parse(text) as Record<string, unknown>,
        ),
      },
    ];
  }),
);
const open = (address: string) => {
  const page = pages.get(address);
  if (!page) throw new Error(`There is no page at ${address}.`);
  return page;
};
// The page for a wrong address is not one that people look for.
const publicPages = [...pages].filter(([address]) => address !== "/404.html");
const provincePages = publicPages.filter(([address]) => /^\/hospitals\/\D+\/$/.test(address));

const picturesOn = (html: string) => all(html, /<img src="\/pictures\/([^"]*)"/g);

test("the pages were built from the files that are here now", () => {
  expect(existsSync(new URL("index.html", dist)), "Run `pnpm build` first.").toBe(true);
  const { pictures, ...from } = JSON.parse(read(BUILT_FROM)) as BuiltFrom;
  expect(from).toEqual(builtFrom(listings));
  expect(pictures.missing).toEqual(
    hospitals
      .filter((place) => pictureFor(place) && !picturesOn(open(pageOf(place.id)).html).length)
      .map(({ id }) => id),
  );
});

test("only a checked place shows a picture, which is of its position and look as they are now", () => {
  const shown: string[] = [];
  for (const place of hospitals) {
    const { html, links } = open(pageOf(place.id));
    const file = pictureFor(place);
    const [picture, ...more] = picturesOn(html);
    expect(more).toEqual([]);
    if (!picture) {
      expect(links).not.toContain("https://openmaptiles.org/");
      continue;
    }
    expect(picture, pageOf(place.id)).toBe(file);
    shown.push(picture);
    const [alt] = all(
      html,
      new RegExp(`${picture}" width="${LOOK.width}" height="${LOOK.height}" alt="([^"]*)"`, "g"),
    );
    expect(alt).toContain(place.name);
    expect(links).toContain("https://openmaptiles.org/");
    // The other one is at the foot of every page.
    expect(links.filter((link) => link.endsWith("openstreetmap.org/copyright"))).toHaveLength(2);
    expect(statSync(new URL(`pictures/${picture}`, dist)).size).toBeLessThanOrEqual(LOOK.mostBytes);
    // So that the budget counts it.
    expect(filesOf(`hospitals/${place.id}/index.html`, dist)).toContain(`pictures/${picture}`);
  }
  expect(globSync("*", { cwd: new URL("pictures/", dist) }).sort()).toEqual(shown.sort());
});

// The files as they are, so that no rule between them and the pages can lose anything unseen.
const listingsOf = Map.groupBy(listings, ({ place }) => place);

test("every place has a page that says all we know about it, without a script", () => {
  for (const place of hospitals) {
    const { text, html, links } = open(pageOf(place.id));
    const way = place.at && directionsTo(place.at);
    const words = [
      place.name,
      kindOf(place),
      place.area,
      place.phone?.show ?? "We have no phone number",
      "A plan can still exclude a hospital.",
      "If a life is at risk, go to the nearest ER first.",
      ...(place.kind === "infirmary" ? ["An infirmary may not have an ER."] : []),
      ...(place.at && !place.isSure ? ["Nobody has checked its place on the map yet."] : []),
      ...(place.at ? [] : ["We do not know its place on the map yet"]),
      `${
        listingsOf.has(place.id)
          ? "If your HMO is not here, we do not know if it is accepted."
          : "We do not know yet which HMOs it takes."
      } ${place.phone ? "Call and ask." : "Ask your HMO, or at the hospital."}`,
    ];
    if (!place.phone) expect(text, pageOf(place.id)).not.toMatch(/\bcall\b/i);
    for (const word of words) expect(text, pageOf(place.id)).toContain(word);
    expect(links.filter((link) => link === "/er/")).toHaveLength(2);
    expect(html.includes("TarCare is not an HMO")).toBe(true);
    expect(links.filter((link) => link.includes("google.com/maps/dir"))).toEqual(
      way ? [way, ...picturesOn(html).map(() => way)] : [],
    );
  }
});

test("a hospital's page has one small script, and a province's page has none", () => {
  const scriptsIn = ({ html }: Page) =>
    html.match(/<script(?! type="application\/ld\+json")/g) ?? [];
  for (const { id } of hospitals) expect(scriptsIn(open(pageOf(id))), pageOf(id)).toHaveLength(1);
  for (const [address, page] of provincePages) expect(scriptsIn(page), address).toEqual([]);
  expect(scriptsIn(open("/hospitals/"))).toEqual([]);
  // The script of the first page would be ten times this.
  const files = filesOf("hospitals/1/index.html", dist).filter((file) => file.endsWith(".js"));
  expect(files.reduce((sum, file) => sum + read(file).length, 0)).toBeLessThan(2_500);
});

test("a page names the HMOs its place lists, with source and day, and no other", () => {
  expect(listingsOf.size).toBeGreaterThan(30);
  for (const { id } of hospitals) {
    const { html, text, links } = open(pageOf(id));
    const its = listingsOf.get(id) ?? [];
    expect(all(html, /<h3[^>]*>([^<]*)<\/h3>/g).sort()).toEqual(
      its.map(({ hmo }) => hmoOf(hmo)?.name).sort(),
    );
    for (const listing of its) {
      const from = `${hmoOf(listing.hmo)?.name ?? ""} From ${sourceOf(listing)} . Checked ${formatDay(listing.checked, null)}`;
      expect(text.replaceAll(" .", ".")).toContain(from.replaceAll(" .", "."));
      if (listing.page) expect(links).toContain(listing.page);
    }
    for (const link of html.match(/<a [^>]*rel="nofollow[^>]*>/g) ?? [])
      expect(link).toContain('rel="nofollow noopener"');
  }
});

test("no page of a hospital or province says that an HMO is refused", () => {
  for (const [address, { text, title, description }] of publicPages)
    if (address.startsWith("/hospitals/"))
      expect([text, ...title, ...description].join(" "), address).not.toMatch(
        /refus|reject|declin|unavailable|(not|never|no longer|n't) (accept|take|list|honou?r)/i,
      );
});

test("a province's page is for finding a place, so it names no HMO", () => {
  expect(provincePages.length).toBeGreaterThan(50);
  // Some hospitals have a name that is also one of an HMO.
  const names = new Set(hospitals.map(({ name }) => name));
  for (const [address, { html }] of provincePages) {
    const said = all(html, />([^<]+)</g).filter((text) => !names.has(text));
    for (const { name } of HMOS) expect(said.join(" "), address).not.toContain(name);
  }
});

test("every public page has its own address, title and description", () => {
  const seen = { title: new Map<string, string>(), description: new Map<string, string>() };
  for (const [address, page] of publicPages) {
    expect(page.canonical, address).toEqual([`${SITE}${address}`]);
    for (const kind of ["title", "description"] as const) {
      expect(page[kind], address).toHaveLength(1);
      const [text = ""] = page[kind];
      expect(text.length).toBeGreaterThan(10);
      expect(seen[kind].get(text), `${address} has the ${kind} of another page`).toBeUndefined();
      seen[kind].set(text, address);
    }
    expect(page.html.match(/<h1[ >]/g), address).toHaveLength(1);
  }
});

test("every public page can be reached by links from the first page, and no link is dead", () => {
  const reached = new Set(["/"]);
  // A set also gives what is added while it is read.
  for (const address of reached)
    for (const link of open(address).links) {
      if (!link.startsWith("/") && !link.startsWith("#")) continue;
      const { pathname, hash } = new URL(link, `${SITE}${address}`);
      const page = open(pathname);
      if (link.startsWith("#") && hash !== "#")
        expect(page.html.includes(`id="${hash.slice(1)}"`), `${address} has ${link}`).toBe(true);
      reached.add(pathname);
    }
  expect([...reached].sort()).toEqual(publicPages.map(([address]) => address).sort());
});

test("the sitemap has every public page, and search engines are told where it is", () => {
  expect(all(read("sitemap.xml"), /<loc>([^<]*)<\/loc>/g).sort()).toEqual(
    publicPages.map(([address]) => `${SITE}${address}`).sort(),
  );
  expect(read("robots.txt")).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  expect(read("_headers")).toContain("https://dev.tarcare.com/*\n  X-Robots-Tag: noindex\n");
});

test("each short link leads to a page that is there", () => {
  const rules = read("_redirects")
    .trim()
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .map((line) => line.split(" "));
  expect(rules.map(([from]) => from)).toEqual(["/map", "/map/", "/h/:place", "/h/:place/"]);
  for (const [, to = ""] of rules)
    for (const { id } of hospitals) open(new URL(to.replace(":place", String(id)), SITE).pathname);
  for (const { id } of hospitals)
    expect(open(pageOf(id)).html).toContain(`data-share="${shortLinkOf(id)}"`);
});

test("the data for search engines says only what the page shows", () => {
  for (const place of hospitals) {
    const { data, text } = open(pageOf(place.id));
    const about = data.find((one) => one["@type"] !== "BreadcrumbList") ?? {};
    expect(about["@type"]).toBe(place.kind === "hospital" ? "Hospital" : "MedicalOrganization");
    expect(about.url).toBe(`${SITE}${pageOf(place.id)}`);
    expect(about.telephone).toBe(place.phone?.dial);
    const { streetAddress, addressLocality, addressRegion } = about.address as Record<
      string,
      string | undefined
    >;
    for (const shown of [about.name, streetAddress, addressLocality, addressRegion])
      if (shown !== undefined) expect(text).toContain(shown);
  }
});

test("the breadcrumbs lead up from every hospital and province", () => {
  const steps = ({ data }: Page) =>
    (data.find((one) => one["@type"] === "BreadcrumbList")?.itemListElement ?? []) as {
      position: number;
      name: string;
      item: string;
    }[];
  for (const [address, page] of publicPages) {
    const depth = /^\/hospitals\/\d/.test(address) ? 3 : /^\/hospitals\/\D/.test(address) ? 2 : 0;
    const all = steps(page);
    expect(all.map(({ position }) => position)).toEqual([1, 2, 3].slice(0, depth));
    for (const [i, { name, item }] of all.entries()) {
      const { pathname } = new URL(item);
      expect(page.text).toContain(name);
      if (i < depth - 1) expect(page.links).toContain(pathname);
      else expect(pathname).toBe(address);
    }
  }
});
