import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { faultsOf } from "./faults.ts";

const dist = new URL("../../dist/", import.meta.url);
const built = (path: string) =>
  readFileSync(new URL(`.${path.endsWith("/") ? `${path}index.html` : path}`, dist), "utf8");

// The built site, with an API that finds every spot, and one address that answers something else.
const siteWith =
  (path?: string, other?: (asked: string) => Response): typeof fetch =>
  (input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    const asked = typeof init?.body === "string" ? init.body : "";
    if (pathname === path && other) return Promise.resolve(asked).then(other);
    const text = pathname === "/api/places" ? `{"spots":[${asked}]}` : built(pathname);
    return Promise.resolve(new Response(text));
  };
const faultsWith = (path?: string, other?: (asked: string) => Response) =>
  faultsOf("https://tarcare.com", siteWith(path, other));

// So that a change to the pages is noticed here, and not by an email after the deploy.
test("the built site has no fault", async () => {
  expect(await faultsWith()).toEqual([]);
});

const SITEMAP = "Sitemap: https://tarcare.com/sitemap.xml";
test.each<[string, string, (asked: string) => Response, string]>([
  ["the start is broken", "/", () => new Response("", { status: 500 }), "/ answers 500"],
  ["the start goes elsewhere", "/", () => new Response(null, { status: 302 }), "/ answers 302"],
  ["someone else has the address", "/", () => new Response("TarCare"), "/ is not our page"],
  [
    "a hospital is gone",
    "/hospitals/659/",
    () => new Response("", { status: 404 }),
    "/hospitals/659/ answers 404",
  ],
  [
    "search engines must leave the start out",
    "/",
    () => new Response(built("/"), { headers: { "X-Robots-Tag": "noindex" } }),
    "/ tells search engines to leave it out",
  ],
  [
    "robots may read nothing",
    "/robots.txt",
    () => new Response(`User-agent: *\nDisallow: /\n${SITEMAP}`),
    "/robots.txt keeps robots away from every page",
  ],
  [
    "the sitemap is not named",
    "/robots.txt",
    () => new Response("User-agent: *\nAllow: /"),
    "/robots.txt does not name the sitemap",
  ],
  [
    "the database has no spots",
    "/api/places",
    (asked) => new Response(asked.includes("659") ? asked : '{"spots":[]}'),
    "/api/places does not find pasig",
  ],
  [
    "the database has no places",
    "/api/places",
    (asked) => new Response(asked, { status: asked.includes("659") ? 500 : 200 }),
    "/api/places answers 500",
  ],
  [
    "there is no answer",
    "/api/places",
    () => {
      throw new TypeError("fetch failed", { cause: new Error("no such address") });
    },
    "/api/places does not answer: Error: no such address",
  ],
])("says so when %s", async (_, path, other, fault) => {
  expect(await faultsWith(path, other)).toEqual([fault]);
});

test.each([
  ["robots", "noindex"],
  ["googlebot", "none"],
])("the start itself tells %s: %s", async (name, content) => {
  const meta = `<head><meta name="${name}" content="${content}">`;
  const start = () => new Response(built("/").replace("<head>", meta));
  expect(await faultsWith("/", start)).toEqual(["/ tells search engines to leave it out"]);
});

test("words about robots in the description are no fault", async () => {
  const words = '<head><meta name="description" content="None of the robots">';
  const start = () => new Response(built("/").replace("<head>", words));
  expect(await faultsWith("/", start)).toEqual([]);
});

test("a rule for a part of the site is no fault", async () => {
  const robots = () => new Response(`User-agent: *\nDisallow: /api/\nDisallow:\n${SITEMAP}`);
  expect(await faultsWith("/robots.txt", robots)).toEqual([]);
});

test.each(["/robots.txt", "/api/places"])(
  "%s may stay out of the results of a search",
  async (path) => {
    const unlisted = (asked: string) =>
      new Response(asked || built(path), { headers: { "X-Robots-Tag": "noindex" } });
    expect(await faultsWith(path, unlisted)).toEqual([]);
  },
);

test.each(["Disallow: /*", "Disallow: *", "disallow : / # all"])(
  "%s keeps robots away",
  async (rule) => {
    const robots = () => new Response(`User-agent: *\n${rule}\n${SITEMAP}`);
    expect(await faultsWith("/robots.txt", robots)).toEqual([
      "/robots.txt keeps robots away from every page",
    ]);
  },
);

test("a request that hangs is given up", async () => {
  const over = AbortSignal.abort(new Error("too long"));
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(over);
  // The real fetch stops for this signal too.
  const hanging: typeof fetch = (_, init) =>
    new Promise((_resolve, reject) => {
      if (init?.signal === over) reject(new Error("too long"));
    });
  expect(await faultsOf("https://tarcare.com", hanging)).toContain(
    "/ does not answer: Error: too long",
  );
  timeout.mockRestore();
});
