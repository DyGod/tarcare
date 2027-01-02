// The checks of "Found by search" in docs/scorecard.md that a tool can make, over every page in
// dist. Run it after a build, with the same FOR_SITE.
import { existsSync, globSync, readFileSync, statSync } from "node:fs";
import { expect, test } from "vitest";
import { LOOK, pictureFor, sharedOf } from "../../src/data/pictures.ts";
import { hospitals, listings, shown } from "../../src/data/this-site.ts";
import { townNamesIn, withPlaces } from "../../src/data/towns.ts";
import { formatKm } from "../../src/rules/distance.ts";
import { ER_VERSIONS, hashOf } from "../../src/rules/address.ts";
import {
  aboutHmo,
  entriesOf,
  groupsOfHmo,
  headingOfHmo,
  HMO_INDEX,
  MAIN_HMOS,
  markOf,
  newestDayOfHmo,
  pageOfHmo,
  sourcesOfHmo,
  titleOfHmo,
} from "../../src/rules/hmo-pages.ts";
import { cardOf, HMOS, hmoOf } from "../../src/rules/hmos.ts";
import {
  answerOf,
  countPlaces,
  directionsTo,
  kindOf,
  listed,
  mapSearchFor,
  nearbyHospitals,
  pageOf,
  shortLinkOf,
  sourcesOf,
} from "../../src/rules/hospital.ts";
import { formatDay } from "../../src/rules/listings.ts";
import { kindLabel } from "../../src/rules/nearby.ts";
import { LOGO, organizationId } from "../../src/rules/organization.ts";
import { pageOfProvince } from "../../src/rules/province.ts";
import { SUPPORT } from "../../src/rules/report.ts";
import { TAP_PAGES } from "../../src/rules/taps.ts";
import { aboutTown, pageOfTown } from "../../src/rules/town.ts";
import { MARKS, readMarks } from "../indexnow/marks.ts";
import { KEY } from "../indexnow/tell.ts";
import { builtFrom } from "./data.ts";
import { filesOf } from "./files.ts";
import { BUILT_FROM, type BuiltFrom } from "./why-not.ts";

const SITE = "https://tarcare.com";
const dist = new URL("../../dist/", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, dist), "utf8");
if (!existsSync(new URL(BUILT_FROM, dist)))
  throw new Error("Nothing is built. Run `pnpm build` first.");
const { pictures: builtPictures, ...built } = JSON.parse(read(BUILT_FROM)) as BuiltFrom;
// Those of the build, also when this runs without the same TOWNS.
const townPages = townNamesIn(built.townList).map((name) => withPlaces(name, hospitals));
const towns = new Map(townPages.map((town) => [pageOfTown(town), town]));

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
const provincePages = publicPages.filter(
  ([address]) => /^\/hospitals\/\D+\/$/.test(address) && !towns.has(address),
);

const picturesOn = (html: string) => all(html, /<img src="\/pictures\/([^"]*)"/g);

test("the pages were built from the files that are here now", () => {
  expect(built).toEqual(builtFrom({ ...shown, towns: townPages }, built.townList));
  expect(builtPictures.missing).toEqual(
    hospitals
      .filter(
        (place) => pictureFor(place, hospitals) && !picturesOn(open(pageOf(place.id)).html).length,
      )
      .map(({ id }) => id),
  );
});

test("only a checked place shows a picture, which is of its position and look as they are now", () => {
  const shown: string[] = [];
  for (const place of hospitals) {
    const { html, links } = open(pageOf(place.id));
    const file = pictureFor(place, hospitals);
    const [picture, ...more] = picturesOn(html);
    expect(more).toEqual([]);
    if (!picture) {
      expect(links).not.toContain("https://openmaptiles.org/");
      continue;
    }
    expect(picture, pageOf(place.id)).toBe(file);
    shown.push(picture, sharedOf(picture));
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
      kindLabel(place),
      place.town,
      place.province,
      place.owner === "government" ? "Government" : "Private",
      place.phone?.show ?? "We have no phone number",
      "Life at risk? Go to the nearest ER first.",
      ...(place.kind === "infirmary" ? ["An infirmary may not have an ER."] : []),
      ...(place.at && !place.isSure ? ["Nobody has checked its place on the map."] : []),
      ...(place.at ? [] : ["Not on our map yet, so our search does not show it."]),
      ...(place.inPhilHealth ? [] : ["Not in PhilHealth's list of hospitals and infirmaries."]),
      `${answerOf(place)} A plan can still exclude it. ${
        place.phone ? "Call first." : "Ask your HMO or the hospital first."
      }`,
      ...(listingsOf.has(place.id)
        ? ["Suggest an update"]
        : ["We have no list to show yet.", "Do you know which HMOs it takes? Tell us"]),
      ...(listingsOf.has(place.id) ? ["HMO not here? We do not know if it is accepted."] : []),
    ];
    expect(plain(html)).toContain(`title="${kindOf(place)}"`);
    if (!place.phone) expect(text, pageOf(place.id)).not.toMatch(/\bcall\b/i);
    for (const word of words) expect(text, pageOf(place.id)).toContain(word);
    expect(text.includes("PhilHealth"), pageOf(place.id)).toBe(!place.inPhilHealth);
    // The third is in the part with the hospitals nearby.
    expect(links.filter((link) => link === "/er/")).toHaveLength(
      nearbyHospitals(place, hospitals).length ? 3 : 2,
    );
    expect(html.includes("TarCare is not an HMO")).toBe(true);
    expect(links.filter((link) => link.includes("google.com/maps/dir"))).toEqual(
      way ? [way, way, ...picturesOn(html).map(() => way)] : [],
    );
  }
});

test("a page leads on to the hospitals nearest to it, each to a page that is there, and says what that is worth", () => {
  const part = (html: string) =>
    /<section class="card"><h2>Other hospitals nearby<\/h2>[^]*?<\/section>/.exec(html)?.[0];
  let withPart = 0;
  for (const place of hospitals) {
    const address = pageOf(place.id);
    const { html, text } = open(address);
    const nearby = nearbyHospitals(place, hospitals);
    const shown = part(html);
    if (!nearby.length) {
      expect(shown, address).toBeUndefined();
      expect(text, address).not.toContain("Other hospitals nearby");
      continue;
    }
    withPart++;
    expect(place.at, address).not.toBeNull();
    expect(shown, address).toBeDefined();
    const said = shown ?? "";
    const hrefs = all(said, /<a [^>]*?href="(\/hospitals\/[^"]*)"/g);
    expect(hrefs, address).toEqual(nearby.map(({ id }) => pageOf(id)));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs, address).not.toContain(address);
    for (const href of hrefs) expect(pages.has(href), `${href} from ${address}`).toBe(true);
    const items = said.split('<li class="place">').slice(1);
    expect(items).toHaveLength(nearby.length);
    nearby.forEach((other, index) => {
      const item = plain(items[index] ?? "");
      expect(item).toContain(other.name);
      expect(item).toContain(other.town);
      expect(item).toContain(kindLabel(other));
      expect(item).toContain(formatKm(other.km));
      expect(other.kind).toBe("hospital");
      expect(item).not.toContain("tel:");
    });
    const [intro = ""] = all(said, /<p class="small">([^]*?)<\/p>/g);
    const words = intro.replace(/<[^>]*>/g, "");
    expect(words).toContain("In a straight line, not by road.");
    expect(words).toContain("Not for emergencies: find an ER first.");
    expect(all(said, /<a [^>]*?href="(\/er\/)"/g)).toEqual(["/er/"]);
    expect(words).not.toMatch(/accept|HMO|list/i);
    // It is the last card, and the search for more is still above it.
    expect(html.indexOf("Other hospitals nearby")).toBeGreaterThan(
      html.indexOf("Accredited HMO List"),
    );
    expect(/<\/section>\s*<\/main>/.test(html.slice(html.indexOf("Other hospitals nearby")))).toBe(
      true,
    );
    expect(text).toContain("Search your HMO at other hospitals near here");
  }
  expect(withPart).toBeGreaterThan(0);
});

test("a place without a position leads to its province, and has no hospitals nearby", () => {
  for (const place of hospitals.filter(({ at }) => !at)) {
    const { text, links } = open(pageOf(place.id));
    expect(text).not.toContain("Other hospitals nearby");
    expect(text).toContain(`Other hospitals in ${place.province}`);
    expect(links).toContain(pageOfProvince(place.province));
  }
});

test("a page leads to the hospital's own website, or else once to a search for it", () => {
  let known = 0;
  for (const place of hospitals) {
    const { html, text, links } = open(pageOf(place.id));
    const { website } = place;
    const [link = "", ...more] =
      html.match(/<a [^>]*title="The hospital's own website"[^>]*>/g) ?? [];
    expect(more).toEqual([]);
    expect(link !== "", pageOf(place.id)).toBe(website !== null);
    if (website) {
      known += 1;
      expect(plain(link)).toContain(`href="${website}" target="_blank" rel="nofollow noopener"`);
    }
    expect(/ Website /.test(text)).toBe(website !== null);
    const searches = links.filter((one) => one.includes("google.com/maps/search"));
    // Without a point, the search is the large button.
    expect(searches).toEqual(website && place.at ? [] : [mapSearchFor(place)]);
    expect(text.split("Search Google Maps")).toHaveLength(searches.length + 1);
  }
  expect(known).toBeGreaterThan(100);
});

test("a hospital's page has one small script, and that of a province or a town has none", () => {
  const scriptsIn = ({ html }: Page) =>
    html.match(/<script(?! type="application\/ld\+json")/g) ?? [];
  for (const { id } of hospitals) expect(scriptsIn(open(pageOf(id))), pageOf(id)).toHaveLength(1);
  for (const [address, page] of provincePages) expect(scriptsIn(page), address).toEqual([]);
  for (const address of towns.keys()) expect(scriptsIn(open(address)), address).toEqual([]);
  expect(scriptsIn(open("/hospitals/"))).toEqual([]);
  // The script of the first page would be ten times this.
  const files = filesOf("hospitals/1/index.html", dist).filter((file) => file.endsWith(".js"));
  expect(files.reduce((sum, file) => sum + read(file).length, 0)).toBeLessThan(2_500);
});

test("a page with a script and a button that is counted when tapped says its kind, and only these say one", () => {
  const kindOf = ({ html }: Page) => /<body[^>]* data-tap-page="([^"]*)"/.exec(html)?.[1];
  const isCounted = ({ html }: Page) => /\sdata-(directions|call|share)[\s=>]/.test(html);
  const hasScript = ({ html }: Page) =>
    /<script(?! type="application\/ld\+json")[^>]* src=/.test(html);
  const withKind = new Map<string, string | undefined>();
  for (const [address, page] of pages) {
    if (isCounted(page) && hasScript(page)) expect(TAP_PAGES, address).toContain(kindOf(page));
    if (kindOf(page) !== undefined) withKind.set(address, kindOf(page));
  }
  // The kind is never an address or the number of a hospital, so there are four words for all of them.
  const kinds = new Map([
    ["/", "home"],
    ["/er/", "er"],
    ["/pinakamalapit-na-er/", "er-tl"],
    ...hospitals.map(({ id }) => [pageOf(id), "hospital"] as const),
  ]);
  expect(withKind).toEqual(kinds);
  expect(new Set(withKind.values())).toEqual(new Set(TAP_PAGES));
});

test("a page names the HMOs its place lists, with card and day, and no other", () => {
  expect(listingsOf.size).toBeGreaterThan(30);
  for (const { id, listings } of hospitals) {
    const { html, text } = open(pageOf(id));
    const its = listingsOf.get(id) ?? [];
    expect(text).toContain(
      `Accredited HMO List ${its.length ? `${its.length} ` : "We have no list to show yet."}`,
    );
    const rows = plain(/<ul class="hmos">([^]*?)<\/ul>/.exec(html)?.[1] ?? "").split("<li>");
    expect(all(html, /<h3[^>]*>(?:<a [^>]*>)?([^<]*)(?:<\/a>)?<\/h3>/g).sort()).toEqual(
      its.map(({ hmo }) => hmoOf(hmo)?.name).sort(),
    );
    for (const listing of its) {
      const hmo = hmoOf(listing.hmo);
      const day = formatDay(listing.checked, null);
      expect(text).toContain(`${hmo?.name ?? ""} Checked ${day} `);
      const row = rows.find((one) => one.includes(`${hmo?.name ?? ""}</`)) ?? "";
      expect(row).toContain(`<use href="${cardOf(hmo)}">`);
      expect(row).toContain(`title="Checked ${day}"`);
      expect(row).toContain(`<time datetime="${listing.checked}">`);
      // Only the name of a main HMO leads on, to the page of that HMO.
      expect(all(row, /<a [^>]*href="([^"]*)"/g)).toEqual(hmo?.main ? [pageOfHmo(hmo)] : []);
      expect(row.replace(/<h3>[^]*?<\/h3>/, "")).not.toMatch(/<a |\bfrom\b/i);
    }
    // Once for all of them, with each page that any is from.
    const sources = /<div class="sources">([^]*?)<\/div>/.exec(html)?.[1] ?? "";
    expect(sources !== "").toBe(its.length > 0);
    expect(all(sources, /<a [^>]*href="([^"]*)"/g).sort()).toEqual(
      [...new Set(its.flatMap(({ page }) => page ?? []))].sort(),
    );
    // In the order of the page. The file of listings has another one.
    const { said, links } = sourcesOf(listings);
    for (const words of [said, ...links.map(({ words }) => words)])
      expect(plain(sources)).toContain(words);
    for (const link of html.match(/<a [^>]*rel="nofollow[^>]*>/g) ?? [])
      expect(link).toContain('rel="nofollow noopener"');
  }
});

test("no page of a hospital, province or town says that an HMO is refused", () => {
  for (const [address, { text, title, description }] of publicPages)
    if (address.startsWith("/hospitals/") || address.startsWith("/hmo/"))
      expect([text, ...title, ...description].join(" "), address).not.toMatch(
        /refus|reject|declin|unavailable|(not|never|no longer|n't) (accept|take|list|honou?r)|\b(0|no|none|without) (of the )?(hospitals?|HMOs?)\b (list|accept|take|in)/i,
      );
});

// The part of a town's page with this id, or nothing.
const partOf = (html: string, id: string) =>
  html.split(` id="${id}"`)[1]?.split("</section>")[0] ?? "";
// What it says of each place, by the number of the place.
const saidOf = (html: string) =>
  new Map(
    html
      .split('<a class="tap" href="/hospitals/')
      .slice(1)
      .map((one) => [Number(one.split("/")[0]), one]),
  );

// The few cards of the HMOs of a place in a list, or that we do not know them. Says if there are any.
function expectPreview(id: number, said: string, address: string): boolean {
  const its = (listingsOf.get(id) ?? []).map(({ hmo }) => hmo);
  const shown = /<p class="preview">[^]*?<\/p>/.exec(said)?.[0] ?? "";
  expect(said.split("</li>")[0]?.replace(shown, "")).not.toMatch(/HMO|#card-/);
  if (!its.length) {
    expect(shown, `${id} at ${address}`).toMatch(/>\s*HMOs not known yet\s*</);
    expect(shown).not.toContain("#card-");
    return false;
  }
  const own = HMOS.filter((hmo) => hmo.main && its.includes(hmo.id)).slice(0, 4);
  const known = own.length ? own : HMOS.filter((hmo) => its.includes(hmo.id)).slice(0, 1);
  const more = its.length - known.length;
  expect(all(shown, /<use href="([^"]*)"/g)).toEqual(known.map(cardOf));
  const parts = [...known.map(({ name }) => name), ...(more ? [`${more} more`] : [])];
  expect(plain(shown)).toContain(`>HMOs: ${listed(parts)}</span>`);
  expect(shown.includes(`>+${more}<`)).toBe(more > 0);
  expect(shown).not.toContain("<a ");
  return true;
}

test("a province's page names at most 4 HMOs of a place, counts the rest, and says when we know none", () => {
  expect(provincePages.length).toBeGreaterThan(50);
  // Some hospitals have a name that is also one of an HMO.
  const names = new Set(hospitals.map(({ name }) => name));
  let previews = 0;
  for (const [address, { html }] of provincePages) {
    const said = saidOf(/<ul class="towns">[^]*<\/main>/.exec(html)?.[0] ?? "");
    expect(said.size).toBe(
      hospitals.filter(({ province }) => pageOfProvince(province) === address).length,
    );
    for (const [id, one] of said) {
      previews += Number(expectPreview(id, one, address));
      const phone = hospitals.find((place) => place.id === id)?.phone;
      if (phone) expect(one).toContain(`href="tel:${phone.dial}"`);
    }
    const elsewhere = html
      .replace(/<p class="preview">[^]*?<\/p>/g, "")
      .replace(/<nav aria-label="Hospitals by HMO">[^]*?<\/nav>/, "");
    const others = all(elsewhere, />([^<]+)</g).filter((text) => !names.has(text));
    for (const { name } of HMOS) expect(others.join(" "), address).not.toContain(name);
    expect(html.split('id="card-other"').length - 1, address).toBe(html.includes("<use ") ? 1 : 0);
  }
  expect(previews).toBeGreaterThan(30);
});

test("a province's page has a header for each town, with how many places it has", () => {
  for (const [address, { html }] of provincePages) {
    const its = hospitals.filter(({ province }) => pageOfProvince(province) === address);
    const towns = Map.groupBy(its, ({ town }) => town);
    const headers = [
      ...html.matchAll(/<h2 class="band">([^<]*)<\/h2>\s*<p class="small">([^<]*)</g),
    ];
    expect(
      headers.map(([, town = "", many = ""]) => `${plain(town)}: ${many}`).sort(),
      address,
    ).toEqual(
      towns.size > 1 ? [...towns].map(([town, all]) => `${town}: ${countPlaces(all)}`).sort() : [],
    );
  }
});

test("a town's page has every place in it, with its level, phone and the cards of a few HMOs", () => {
  for (const [address, { town, places, near, ...name }] of towns) {
    const { html, text, title, description, links } = open(address);
    expect(title[0]).toContain(`Hospitals in ${town}`);
    expect(description[0]).toContain(town);
    expect(text).toContain(aboutTown({ town, ...name }, places));
    expect(text).toContain(
      "If your HMO is missing at a hospital, we do not know if it is accepted there.",
    );
    expect(text).toContain("A plan can still exclude a hospital.");
    // For whoever is in a hurry, who may be far from the center.
    expect(html).toContain('<a class="to-er" href="/er/">');
    expect(links).toContain(`/er/#near=${near}`);
    const parts = ["listed", "unknown", "infirmaries"].map((id) => saidOf(partOf(html, id)));
    expect(parts.flatMap((part) => [...part.keys()]).sort()).toEqual(
      places.map(({ id }) => id).sort(),
    );
    const [listed, unknown, infirmaries] = parts;
    for (const place of places) {
      const its = listingsOf.get(place.id) ?? [];
      const part = place.kind === "infirmary" ? infirmaries : its.length ? listed : unknown;
      const said = part?.get(place.id) ?? "";
      expect(plain(said), `${place.id} at ${address}`).toContain(place.name);
      expect(said).toContain(kindLabel(place));
      if (place.phone) expect(said).toContain(`href="tel:${place.phone.dial}"`);
      expectPreview(place.id, said, address);
    }
  }
});

test("a town's page has a part for each HMO that is listed there, with an address of its own and the day we checked each", () => {
  for (const [address, { town, places, near }] of towns) {
    const { html, links } = open(address);
    for (const { id, name } of HMOS) {
      const its = places.filter((place) => listingsOf.get(place.id)?.some(({ hmo }) => hmo === id));
      const part = partOf(html, id);
      expect(links.includes(`#${id}`), `${address}#${id}`).toBe(its.length > 0);
      expect([...saidOf(part).keys()].sort()).toEqual(its.map((place) => place.id).sort());
      if (!its.length) continue;
      const [header = ""] = /<h3 class="band">[^]*?<\/h3>/.exec(part) ?? [];
      expect(plain(header)).toContain(`</svg>${name}</h3>`);
      expect(header).toContain(`<use href="${cardOf(hmoOf(id))}">`);
      expect(part).toContain(`We know of ${countPlaces(its)}<`);
      expect(all(part, /<p class="links"><a href="([^"]*)"/g)).toEqual([
        `/#hmo=${id}&near=${near}`,
      ]);
      expect(plain(part)).toContain(`${name} near ${town}</a>`);
      for (const place of its) {
        const said = saidOf(part).get(place.id) ?? "";
        const { checked = "" } = listingsOf.get(place.id)?.find(({ hmo }) => hmo === id) ?? {};
        expect(said, pageOf(place.id)).toContain(kindLabel(place));
        expect(said).toContain(`title="Checked ${formatDay(checked, null)}"`);
        expect(all(said, /<time datetime="([^"]*)"/g)).toEqual([checked]);
      }
    }
  }
});

test("the ERs outside a town are hospitals of other towns, with a distance from its center", () => {
  for (const [address, { town, places }] of towns) {
    const { html, text } = open(address);
    expect(text).toContain(`From the center of ${town}, in a straight line.`);
    const outside = saidOf(partOf(html, "outside"));
    expect(outside.size, address).toBe(3);
    for (const [id, said] of outside) {
      expect(places.map((place) => place.id)).not.toContain(id);
      const place = hospitals.find((one) => one.id === id);
      expect(place?.kind).toBe("hospital");
      expect(said.includes("Nobody has checked its place on the map")).toBe(!place?.isSure);
      expect(said).toMatch(/\d\s(km|m)</);
    }
  }
});

test("a town has one page, and that of its province and of each of its hospitals lead there", () => {
  for (const [address, { town, province, places }] of towns) {
    const page = open(address);
    const isProvince = pageOfProvince(province) === address;
    if (!isProvince) expect(open(pageOfProvince(province)).links).toContain(address);
    expect(page.links.includes(pageOfProvince(province))).toBe(!isProvince);
    for (const { id } of places) expect(open(pageOf(id)).links).toContain(address);
    expect(pages.has(pageOfProvince(town)), town).toBe(isProvince);
    expect(page.data.map((one) => one["@type"])).toEqual(["BreadcrumbList"]);
  }
  const deep = publicPages.filter(([address]) => /^\/hospitals\/[^/]+\/[^/]+\/$/.test(address));
  for (const [address] of deep) expect(towns.has(address), address).toBe(true);
});

test("search engines read on the first page what it says, with the words people look for", () => {
  const { title, description } = open("/");
  for (const [said = ""] of [title, description]) expect(said).toMatch(/\bHMO\b.*\bhospital/);
  expect(title[0]).toMatch(/^HMO accredited hospitals near you\b/);
  expect(description[0]).toMatch(/^Locate your nearest ER\b/);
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

const FINDERS = {
  "/": "Find HMO accredited hospitals near you",
  "/er/": "Find the nearest ER (emergency room)",
  "/pinakamalapit-na-er/": "Hanapin ang pinakamalapit na ER",
};

test("the main heading of a page that finds hospitals says what it does, and is not the logo", () => {
  for (const [address, words] of Object.entries(FINDERS)) {
    const { html } = open(address);
    expect(all(html, /<h1 id="start-title" tabindex="-1">([^<]*)<\/h1>/g), address).toEqual([
      words,
    ]);
    expect(/<header>[^]*?<\/header>/.exec(html)?.[0], address).not.toMatch(/<h\d/);
  }
});

test("search engines are asked not to quote errors, waiting and saved results, and nothing else", () => {
  const start = ["saved", "unstarted", "offer", "linked", "card", "wait", "problem"];
  const quiet: Record<string, string[]> = {
    "/report/": ["<div data-nosnippet>", "unstarted"],
  };
  for (const address of Object.keys(FINDERS)) quiet[address] = start;
  for (const [address, { html }] of pages) {
    const tags = html.match(/<[^<>]* data-nosnippet[^<>]*>/g) ?? [];
    for (const tag of tags) expect(tag, address).toMatch(/^<(span|div|section) /);
    const names = tags.map(
      (tag) => /id="([^"]*)"/.exec(tag)?.[1] ?? /class="([^"]*)"/.exec(tag)?.[1] ?? tag,
    );
    expect(names, address).toEqual(quiet[address] ?? []);
  }
});

test("the ER page names itself and the one in the other language, and no other page has two", () => {
  const versions = Object.entries(ER_VERSIONS).map(([code, path]) => `${code} ${SITE}${path}`);
  for (const [address, { html, links }] of publicPages) {
    const isEr = Object.values(ER_VERSIONS).includes(address);
    const named = [...html.matchAll(/<link rel="alternate" hreflang="([^"]*)" href="([^"]*)"/g)];
    expect(
      named.map(([, code = "", href = ""]) => `${code} ${href}`),
      address,
    ).toEqual(isEr ? versions : []);
    if (isEr) for (const path of [ER_VERSIONS.en, ER_VERSIONS.tl]) expect(links).toContain(path);
    expect(all(html, /<html lang="([^"]*)"/g), address).toEqual([
      address === ER_VERSIONS.tl ? "fil" : "en",
    ]);
  }
  expect(open(ER_VERSIONS.tl).title[0]).toContain("pinakamalapit na ER o ospital");
  expect(open(ER_VERSIONS.tl).description[0]).toContain("pinakamalapit na ospital");
});

const pngSizeOf = (file: string) => {
  const bytes = readFileSync(new URL(file, dist));
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

test("a link to any public page shows its own words and our picture in a chat", () => {
  const tagsOf = ({ html }: Page) =>
    [...html.matchAll(/<meta (?:property|name)="((?:og|twitter):[^"]*)" content="([^"]*)"/g)].map(
      ([, name = "", content = ""]) => [name, plain(content)] as const,
    );
  const pictures = new Set<string>();
  for (const [address, page] of publicPages) {
    const tags = tagsOf(page);
    // A hospital with a picture shows that one, and every other page the same.
    const [own] = picturesOn(page.html);
    const { "og:image": picture = "", "og:image:alt": alt, ...others } = Object.fromEntries(tags);
    const isFilipino = address === ER_VERSIONS.tl;
    expect(tags, address).toHaveLength(isFilipino ? 12 : 11);
    expect(others, address).toEqual({
      "og:title": page.title[0],
      "og:description": page.description[0],
      "og:url": page.canonical[0],
      "og:type": "website",
      "og:site_name": "TarCare",
      ...(isFilipino && { "og:locale": "tl_PH" }),
      "og:image:type": own ? "image/jpeg" : "image/png",
      "og:image:width": "1200",
      "og:image:height": "630",
      "twitter:card": "summary_large_image",
    });
    expect(alt).toContain("TarCare");
    if (own) {
      expect(picture).toBe(`${SITE}/pictures/${sharedOf(own)}`);
      const file = picture.slice(SITE.length + 1);
      expect(statSync(new URL(file, dist)).size).toBeLessThanOrEqual(LOOK.shared.mostBytes);
      expect(filesOf(`${address.slice(1)}index.html`, dist)).not.toContain(file);
    } else pictures.add(picture);
  }
  expect(tagsOf(open("/404.html"))).toEqual([]);
  const [picture = "", ...more] = pictures;
  expect(more).toEqual([]);
  expect(picture.startsWith(`${SITE}/_astro/`)).toBe(true);
  const file = picture.slice(SITE.length + 1);
  expect(pngSizeOf(file)).toEqual([1200, 630]);
  expect(statSync(new URL(file, dist)).size).toBeLessThan(100_000);
  // Nobody who opens a page needs it.
  expect(filesOf("index.html", dist)).not.toContain(file);
  expect(read("sw.js")).not.toContain(file);
});

test("what a chat shows of a hospital starts with its name, then its HMOs, and has the town", () => {
  for (const { id, name, town, area } of hospitals) {
    const { title, description } = open(pageOf(id));
    expect(title[0]?.replace("HMOs at ", "").startsWith(name), pageOf(id)).toBe(true);
    // A title that is too long loses the town, if the name is enough to tell the page apart.
    if (!title[0]?.endsWith(name)) expect(title[0]).toContain(town);
    // The HMOs come first where we know any, because the title right above has the name.
    const start = title[0]?.startsWith("HMOs at ") ? "Lists " : name;
    expect(description[0]?.startsWith(start), pageOf(id)).toBe(true);
    expect(description[0]).toContain(area);
  }
});

test("the other pages say the main thing before a chat cuts it off", () => {
  for (const [address, { title, description }] of publicPages) {
    if (/^\/hospitals\/\d/.test(address)) continue;
    expect(title[0]?.length, address).toBeLessThanOrEqual(65);
    const [first] = description[0]?.split(". ") ?? [];
    expect(first?.length, address).toBeLessThanOrEqual(160);
  }
});

test("all pages have the same two icons, one of them a square PNG large enough for Google, and the budget counts both", () => {
  const icons = new Set(
    [...pages.values()].map(({ html }) =>
      (html.match(/<link [^>]*rel="[^"]*icon[^>]*>/g) ?? []).join("\n"),
    ),
  );
  const [links = "", ...more] = icons;
  expect(more).toEqual([]);
  const [, icon = "", drawing = "", ...others] =
    /^<link rel="icon" type="image\/png" sizes="96x96" href="\/([^"]*)">\n<link rel="icon" type="image\/svg\+xml" sizes="any" href="\/([^"]*)">$/.exec(
      links,
    ) ?? [];
  expect(others).toEqual([]);
  expect(filesOf("index.html", dist)).toContain(drawing);
  const [width = 0, height] = pngSizeOf(icon);
  expect(width).toBe(96);
  expect(height).toBe(width);
  expect(width).toBeGreaterThan(48);
  expect(width % 48).toBe(0);
  expect(filesOf("index.html", dist)).toContain(icon);
  expect(pngSizeOf("apple-touch-icon.png")).toEqual([180, 180]);
});

test("the header of every page has the logo with its name, which leads home from all others", () => {
  const logos = new Set(
    [...pages].map(([address, { html }]) => {
      const [, header = ""] = /<header>([^]*?)<\/header>/.exec(html) ?? [];
      const [, tag, logo = ""] =
        /<(a|span) class="brand"[^>]*>\s*(<img [^>]*>)\s*<\/\1>/.exec(header) ?? [];
      expect(tag, address).toBe(address === "/" ? "span" : "a");
      if (tag === "a") expect(header, address).toContain('<a class="brand" href="/">');
      return logo;
    }),
  );
  const [logo = "", ...more] = logos;
  expect(more).toEqual([]);
  expect(logo).toContain('alt="TarCare"');
  // So that nothing jumps when it arrives.
  expect(logo).toMatch(/ width="\d+"/);
  expect(logo).toMatch(/ height="\d+"/);
  const file = /src="\/([^"]*)"/.exec(logo)?.[1];
  expect(filesOf("index.html", dist)).toContain(file);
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

// Every file that the index names, as one text.
const INDEX = read("sitemap.xml");
const sitemaps = new Map(
  all(INDEX, /<sitemap><loc>([^<]*)<\/loc><\/sitemap>/g).map((address) => {
    const file = address.replace(`${SITE}/`, "");
    return [file, read(file)];
  }),
);
const sitemap = [...sitemaps.values()].join("");

test("the sitemap has a day only for a page with listings: the newest that it shows", () => {
  const days = new Map(
    all(sitemap, /<url>(.*)<\/url>/g).map((one) => [
      /<loc>([^<]*)/.exec(one)?.[1]?.slice(SITE.length),
      /<lastmod>([^<]*)<\/lastmod>/.exec(one)?.[1],
    ]),
  );
  for (const [address, { html }] of publicPages) {
    const shown = all(html, /<time datetime="([^"]*)"/g).sort();
    expect(days.get(address), address).toBe(shown.at(-1));
  }
  const known = [...days.values()].filter((day) => day !== undefined);
  const withDay = [...towns.values()].filter(({ places }) =>
    places.some(({ id }) => listingsOf.has(id)),
  );
  const withHmo = MAIN_HMOS.filter(({ id }) => listings.some(({ hmo }) => hmo === id));
  expect(known).toHaveLength(listingsOf.size + withDay.length + withHmo.length);
  for (const day of known) expect(day).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect(sitemap).not.toMatch(/priority|changefreq/);
});

test("every public page is in one sitemap, with those of its kind, and nothing else is", () => {
  const kinds: Record<string, (address: string) => boolean> = {
    "sitemap-hospitals.xml": (address) => /^\/hospitals\/\d/.test(address),
    "sitemap-places.xml": (address) => /^\/hospitals\/(\D|$)/.test(address),
    "sitemap-hmos.xml": (address) => address.startsWith("/hmo/"),
    "sitemap-pages.xml": (address) => !/^\/(hospitals|hmo)\//.test(address),
  };
  expect([...sitemaps.keys()]).toEqual(Object.keys(kinds));
  for (const [file, isOfKind] of Object.entries(kinds)) {
    const wanted = publicPages.map(([address]) => address).filter(isOfKind);
    expect(wanted, file).not.toEqual([]);
    expect(all(sitemaps.get(file) ?? "", /<loc>([^<]*)<\/loc>/g).sort(), file).toEqual(
      wanted.map((address) => SITE + address).sort(),
    );
  }
  expect(all(sitemap, /<loc>([^<]*)<\/loc>/g)).toHaveLength(publicPages.length);
  expect(globSync("sitemap*", { cwd: dist }).sort()).toEqual(
    ["sitemap.xml", ...Object.keys(kinds)].sort(),
  );
  // We do not know when a file of it changed.
  expect(INDEX).not.toContain("lastmod");
});

test("every robot may read every page, and none may use the API", () => {
  expect(read("robots.txt")).toBe(
    `User-agent: *\nDisallow: /api/\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`,
  );
  expect(read("_headers")).toContain("https://dev.tarcare.com/*\n  X-Robots-Tag: noindex\n");
});

test("the build has a mark of every public page, and the key that proves who sends them", () => {
  const marks = readMarks(JSON.parse(read(MARKS)));
  expect(Object.keys(marks).sort()).toEqual(publicPages.map(([address]) => address).sort());
  expect(KEY).toMatch(/^[a-zA-Z0-9-]{8,128}$/);
  expect(read(`${KEY}.txt`)).toBe(KEY);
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
    const { html, data, text, links } = open(pageOf(place.id));
    const about = data.find((one) => one["@type"] !== "BreadcrumbList") ?? {};
    expect(about["@type"]).toBe(place.kind === "hospital" ? "Hospital" : "MedicalOrganization");
    expect(about.url).toBe(`${SITE}${pageOf(place.id)}`);
    expect(about.telephone).toBe(place.phone?.dial);
    expect(about.sameAs, pageOf(place.id)).toBe(place.website ?? undefined);
    if (about.sameAs) expect(links).toContain(about.sameAs);
    const { streetAddress, addressLocality, addressRegion } = about.address as Record<
      string,
      string | undefined
    >;
    for (const shown of [about.name, streetAddress, addressLocality, addressRegion])
      if (shown !== undefined) expect(text).toContain(shown);
    // A pin says where it is, so only a page with one may say it here too.
    const { geo } = (place.kind === "hospital" ? about : (about.location ?? {})) as {
      geo?: object;
    };
    expect(geo, pageOf(place.id)).toEqual(
      picturesOn(html).length
        ? { "@type": "GeoCoordinates", latitude: place.at?.lat, longitude: place.at?.lon }
        : undefined,
    );
    expect(JSON.stringify(data).match(/"geo"/g) ?? []).toHaveLength(geo ? 1 : 0);
  }
});

test("only the start says the name of the site to search engines", () => {
  const sites = publicPages.flatMap(([address, { data }]) =>
    data.filter((one) => one["@type"] === "WebSite").map((one) => ({ address, ...one })),
  );
  expect(sites).toEqual([
    {
      address: "/",
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "TarCare",
      url: `${SITE}/`,
      publisher: { "@id": `${SITE}/#organization` },
    },
  ]);
});

const ABOUT = "/about/";

test("the about page is built, with its own title, description and address", () => {
  const { title, description, canonical, html } = open(ABOUT);
  expect(title).toEqual(["About TarCare and how we check"]);
  expect(title[0]?.length).toBeLessThanOrEqual(60);
  expect(description[0]?.length).toBeGreaterThan(60);
  expect(canonical).toEqual([`${SITE}${ABOUT}`]);
  expect(html.match(/<h1[ >]/g)).toHaveLength(1);
  expect(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1]).toBe("About TarCare and how we check");
});

test("the foot of every page leads to the about page, next to the terms", () => {
  for (const [address, { html }] of pages) {
    const [, foot = ""] = /(<footer[^]*?<\/footer>)/.exec(html) ?? [];
    expect(all(foot, /<a [^>]*?href="(\/[^"]*)"/g), address).toEqual([
      "/er/",
      "/hospitals/",
      "/report/",
      ABOUT,
      "/terms/",
    ]);
  }
  expect(open("/terms/").links).toContain(ABOUT);
});

test("the about page is in the sitemap, and says that a missing HMO is not a no", () => {
  expect(all(sitemap, /<loc>([^<]*)<\/loc>/g)).toContain(`${SITE}${ABOUT}`);
  const { text, links } = open(ABOUT);
  expect(links).toEqual(
    expect.arrayContaining(["/er/", "/report/", "/terms/", `mailto:${SUPPORT}`]),
  );
  // The line for an emergency comes before anything else is said.
  expect(text.indexOf("Life at risk?")).toBeGreaterThan(-1);
  expect(text.indexOf("Life at risk?")).toBeLessThan(text.indexOf("What TarCare is"));
  expect(text).toContain("we do not know");
  expect(text).toContain("does not mean the hospital refuses it");
  expect(text).toContain("Call");
  expect(text).toContain("the last day we saw or heard");
});

test("no page says that the site is unfinished, and the warnings that matter are still there", () => {
  for (const [address, { html }] of pages)
    expect(html, address).not.toMatch(/still being built|check anything important/i);
  for (const address of [ABOUT, "/terms/"]) {
    const { text } = open(address);
    for (const warning of [
      /life/i,
      "nearest ER",
      "Do not wait for this site.",
      /call (the hospital first|before you go)/i,
      "a plan can exclude a hospital",
      "A hospital can stop accepting an HMO at any time",
      "a phone number or map position can be wrong",
    ])
      expect(text, address).toMatch(warning);
  }
});

test("the about page names where the information comes from, and no one who stands behind it", () => {
  const { text } = open(ABOUT);
  for (const source of [
    "PhilHealth",
    "OpenStreetMap",
    "Overture Maps",
    "the hospital's own website",
    "the HMO's own list",
    "a call to the hospital",
    "an update from a visitor",
  ])
    expect(text, source).toContain(source);
  // Nobody has said whom to name, or that an HMO approved this.
  expect(text).not.toMatch(
    /\b(team|doctors?|volunteers?|founded|founder|partner\w*|approved by|endorse\w*)\b/i,
  );
  expect(text).not.toMatch(/\bour (team|staff|company)\b/i);
});

test("the about page and the terms say that TarCare runs the site, and name no company", () => {
  for (const address of [ABOUT, "/terms/"]) {
    expect(open(address).text, address).toContain("TarCare runs this site.");
    expect(open(address).text, address).not.toMatch(
      /\binc\b|regist|incorporat|licen[cs]|legal|company/i,
    );
  }
  for (const [address, { data }] of publicPages)
    for (const one of data) expect(one, address).not.toHaveProperty("legalName");
});

test("only the about page has the data of an organization, which the start names as its publisher", () => {
  const found = publicPages.flatMap(([address, { data }]) =>
    data.filter((one) => one["@type"] === "Organization").map((one) => ({ address, ...one })),
  );
  expect(found).toEqual([
    {
      address: ABOUT,
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": organizationId(new URL(SITE)),
      name: "TarCare",
      url: `${SITE}/`,
      logo: `${SITE}${LOGO}`,
      contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: SUPPORT },
    },
  ]);
  const start = open("/").data.find((one) => one["@type"] === "WebSite");
  expect(start?.publisher).toEqual({ "@id": organizationId(new URL(SITE)) });
  // Only what the page shows.
  expect(open(ABOUT).text).toContain(SUPPORT.replace("@", "@ "));
  expect(open(ABOUT).html).toContain(`href="mailto:${SUPPORT}"`);
  // The logo is a file that anyone may fetch, large enough for Google.
  const [width = 0, height = 0] = pngSizeOf(LOGO.slice(1));
  expect(Math.min(width, height)).toBeGreaterThanOrEqual(112);
});

test("the breadcrumbs lead up from every hospital, province and town", () => {
  const steps = ({ data }: Page) =>
    (data.find((one) => one["@type"] === "BreadcrumbList")?.itemListElement ?? []) as {
      position: number;
      name: string;
      item: string;
    }[];
  for (const [address, page] of publicPages) {
    const depth = /^\/hospitals\/(\d+|[^/]+\/[^/]+)\/$/.test(address)
      ? 3
      : /^\/hospitals\/\D|^\/hmo\/[^/]+\/$/.test(address)
        ? 2
        : 0;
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

// It must say until when it is right. When this fails, read the file again and move the day on by a year.
test("the file for people who find a security problem is not out of date", () => {
  const [until = ""] = all(read(".well-known/security.txt"), /^Expires: (.*)$/gm);
  expect(new Date(until).getTime()).toBeGreaterThan(Date.now());
});

test("every list of hospitals leads to the nearest ER, and says how many places are behind each name", () => {
  const lists = publicPages.filter(([address]) => /^\/hospitals\/(\D|$)/.test(address));
  expect(lists.length).toBeGreaterThan(50);
  for (const [address, { html, text }] of lists) {
    expect(text, address).toContain("Life at risk? Go to the nearest ER first.");
    expect(html).toContain('<a class="to-er" href="/er/">');
  }
  const { html } = open("/hospitals/");
  const shown = [...html.matchAll(/<a href="([^"]*)">[^<]*<\/a>\s*<span class="small">(\d+)</g)];
  expect(new Map(shown.map(([, address, many]) => [address, Number(many)]))).toEqual(
    new Map(
      [...Map.groupBy(hospitals, ({ province }) => pageOfProvince(province))].map(
        ([address, places]) => [address, places.length],
      ),
    ),
  );
});

test("each of the 8 main HMOs has a page, and a page that lists them, and no other HMO has one", () => {
  expect(MAIN_HMOS).toHaveLength(8);
  const found = publicPages
    .map(([address]) => address)
    .filter((address) => address.startsWith("/hmo/"));
  expect(found.sort()).toEqual([HMO_INDEX, ...MAIN_HMOS.map(pageOfHmo)].sort());
  const index = open(HMO_INDEX);
  expect(index.title[0]).toBe("Accredited hospitals by HMO: TarCare");
  for (const hmo of MAIN_HMOS) {
    const row = new RegExp(
      `<a href="${pageOfHmo(hmo)}">${hmo.name}</a>\\s*<span class="small">(\\d+)<`,
    ).exec(index.html);
    expect(Number(row?.[1]), hmo.name).toBe(entriesOf(hmo, hospitals).length);
    expect(index.html).toContain(`<use href="${cardOf(hmo)}">`);
  }
  // Pairs of an HMO and a city would be near copies.
  for (const address of found) expect(address).toMatch(/^\/hmo\/([a-z0-9-]+\/)?$/);
  expect(index.data.map((one) => one["@type"])).toEqual([]);
  expect(index.links).not.toContain("/hmo/coop-health/");
});

test("an HMO page has every hospital and infirmary that lists the HMO and no other, by group, with a day and a phone", () => {
  for (const hmo of MAIN_HMOS) {
    const address = pageOfHmo(hmo);
    const { html, text, title, description, links, data } = open(address);
    const entries = entriesOf(hmo, hospitals);
    expect(title[0], address).toBe(titleOfHmo(hmo));
    expect(title[0]?.length).toBeLessThanOrEqual(60);
    expect(/<h1[^>]*>([^]*?)<\/h1>/.exec(html)?.[1]?.replace(/<[^>]*>/g, "")).toBe(
      headingOfHmo(hmo),
    );
    expect(text).toContain(aboutHmo(hmo, entries));
    expect(text).toContain("Call first.");
    expect(text).toContain(
      `If ${hmo.name} is missing at a hospital, we do not know if it is accepted there.`,
    );
    expect(text).toContain(sourcesOfHmo(hmo, entries));
    expect(html).toContain('<a class="to-er" href="/er/">');
    expect(links).toContain(`/${hashOf({ hmo: hmo.id, near: "here" })}`);
    expect(links).toContain(HMO_INDEX);
    expect(data.map((one) => one["@type"])).toEqual(["BreadcrumbList"]);
    expect(description[0]).toContain(hmo.name);
    // An HMO's own website is not named, because the repo has none.
    expect(
      links
        .filter((link) => /^https?:/.test(link))
        .every((link) => /openstreetmap|overturemaps|openmaptiles/.test(link)),
    ).toBe(true);
    const said = saidOf(/<ul class="towns">[^]*<\/main>/.exec(html)?.[0] ?? "");
    expect([...said.keys()].sort()).toEqual(entries.map(({ place }) => place.id).sort());
    const groups = groupsOfHmo(hmo, hospitals);
    expect(new Set(groups.map(({ id }) => id)).size).toBe(groups.length);
    expect(all(html, /<h2 class="band">([^<]*)<\/h2>/g)).toEqual(groups.map(({ title }) => title));
    if (groups.length)
      expect(all(html, /<a href="#([^"]*)">/g)).toEqual(groups.map(({ id }) => id));
    for (const group of groups) {
      const part = partOf(html, group.id);
      expect(part).toContain(`We know of ${group.count}`);
      expect(plain(part)).toContain(group.note);
      expect(group.entries.map(({ place }) => place.id)).toEqual([...saidOf(part).keys()]);
      for (const entry of group.entries) {
        const { place, listing } = entry;
        const one = saidOf(part).get(place.id) ?? "";
        expect(plain(one)).toContain(place.name);
        expect(plain(one)).toContain(place.town);
        expect(one).toContain(kindLabel(place));
        expect(one).toContain(`title="Checked ${formatDay(listing.checked, null)}"`);
        expect(all(one, /<time datetime="([^"]*)"/g)).toEqual([listing.checked]);
        if (place.phone) expect(one).toContain(`href="tel:${place.phone.dial}"`);
        expect(one.includes("tel:")).toBe(place.phone !== null);
        const mark = markOf(group, entry, hmo);
        expect(plain(one).includes(mark ?? "\u0000")).toBe(mark !== null);
        // The name is the only link to another page, and it was cut off at its start.
        expect(all(one.split("</li>")[0] ?? "", /<a [^>]*href="(\/[^"]*)"/g)).toEqual([]);
      }
    }
    // Infirmaries are marked and never counted as hospitals.
    const infirmaries = entries.filter(({ place }) => place.kind === "infirmary").length;
    expect(html.match(/<span class="unseen" data-kind-whole>Infirmary</g)?.length ?? 0).toBe(
      infirmaries,
    );
    expect(
      plain(html)
        .match(/We know of [^<]*/g)
        ?.join(" ") ?? "",
    ).toContain(infirmaries ? "infirmar" : "hospital");
    // The newest day, in the sitemap.
    const day = newestDayOfHmo(entries);
    expect(sitemap).toContain(
      `<loc>${SITE}${address}</loc>${day ? `<lastmod>${day}</lastmod>` : ""}</url>`,
    );
  }
});

test("a script is never needed on an HMO page, and no HMO page says that an HMO refuses", () => {
  for (const hmo of MAIN_HMOS) {
    const { html } = open(pageOfHmo(hmo));
    expect(html.match(/<script(?! type="application\/ld\+json")/g) ?? []).toEqual([]);
  }
  const banned = /official|complete list|partner|endorse|authori[sz]ed/i;
  for (const hmo of MAIN_HMOS) {
    const { text } = open(pageOfHmo(hmo));
    // "not complete" is the one place where the word may stand.
    expect(text.replace(/the list is not complete/g, "")).not.toMatch(/\bcomplete\b/i);
    expect(text).not.toMatch(banned);
  }
});

test("hospital, town and province pages and the start and the foot lead to the pages of the main HMOs", () => {
  const main = MAIN_HMOS.map(pageOfHmo);
  const others = HMOS.filter(({ main }) => !main).map(({ id }) => `/hmo/${id}/`);
  for (const [address, { links }] of publicPages) {
    expect(
      links.filter((link) => others.includes(link)),
      address,
    ).toEqual([]);
    if (/^\/hospitals\/\d/.test(address)) {
      const its = hospitals.find(({ id }) => pageOf(id) === address)?.listings ?? [];
      const names = its.flatMap(({ hmo }) => (hmoOf(hmo)?.main ? [`/hmo/${hmo}/`] : []));
      expect(
        links.filter((link) => link.startsWith("/hmo/") && link !== HMO_INDEX),
        address,
      ).toEqual(names);
    }
  }
  for (const [address] of provincePages) {
    const { links } = open(address);
    for (const page of main) expect(links, address).toContain(page);
  }
  for (const address of ["/hospitals/", "/"])
    for (const page of main) expect(open(address).links).toContain(page);
  for (const [address, { places }] of towns) {
    const { links } = open(address);
    for (const hmo of MAIN_HMOS)
      expect(links.includes(pageOfHmo(hmo)), `${address} ${hmo.id}`).toBe(
        places.some(({ listings }) => listings.some((one) => one.hmo === hmo.id)),
      );
  }
});
