import { expect, test } from "vitest";
import { changedPages, markOfPage, readMarks } from "./marks.ts";

const PAGE = `<html><head><title>Hospital A</title>
<meta name="description" content="In Pasig."><link rel="canonical" href="https://tarcare.com/hospitals/1/">
<link rel="stylesheet" href="/_astro/page.aaaa.css"><meta name="version" content="1111"></head>
<body><main><h1 class="big">Hospital A</h1><p>Lists <b>iCare</b> <time datetime="2026-12-01">1 Dec</time></p>
<a href="tel:+6321">Call</a><img src="/pictures/1-aaaa.webp"></main>
<script type="application/ld+json">{"name":"Hospital A"}</script>
<script type="module" src="/_astro/page.bbbb.js"></script><footer>Terms</footer></body></html>`;

const change = (from: string, to: string) => {
  expect(PAGE).toContain(from);
  return markOfPage(PAGE.replace(from, to));
};

test.each([
  ["its title", "<title>Hospital A", "<title>Hospital B"],
  ["its description", "In Pasig.", "In Pasig City."],
  ["a word", "<b>iCare</b>", "<b>Maxicare</b>"],
  ["a day", 'datetime="2026-12-01"', 'datetime="2026-12-02"'],
  ["where a link goes", "tel:+6321", "tel:+6322"],
  ["its data for search engines", '{"name":"Hospital A"}', '{"name":"Hospital B"}'],
])("a page has changed when %s has", (_, from, to) => {
  expect(change(from, to)).not.toBe(markOfPage(PAGE));
});

test.each([
  ["a style", "page.aaaa.css", "page.cccc.css"],
  ["a script", "page.bbbb.js", "page.cccc.js"],
  ["the mark of the service worker", 'content="1111"', 'content="2222"'],
  ["the look of a picture", "1-aaaa.webp", "1-bbbb.webp"],
  ["the foot of every page", "Terms", "Our terms"],
  ["only the way it is written", '<h1 class="big">', '<h1\n  class="small">'],
])("a page has not changed with %s", (_, from, to) => {
  expect(change(from, to)).toBe(markOfPage(PAGE));
});

test("a page that is new, changed or gone counts, and one that stayed does not", () => {
  const before = { "/": "a", "/about/": "b", "/hospitals/1/": "c" };
  const now = { "/": "a", "/about/": "B", "/hospitals/2/": "d" };
  expect(changedPages(before, now)).toEqual(["/about/", "/hospitals/1/", "/hospitals/2/"]);
  expect(changedPages(now, now)).toEqual([]);
  expect(changedPages({}, now)).toEqual(Object.keys(now).sort());
});

test.each([
  [["/"]],
  [null],
  [{ "//example.com/": "a" }],
  [{ "/@example.com/": "a" }],
  [{ ".example.com/": "a" }],
  [{ "/api/nearby": "a" }],
  [{ "/?hmo=icare": "a" }],
  [{ "/about/": 1 }],
])("a file with anything but pages of ours is refused: %j", (file) => {
  expect(() => readMarks(file)).toThrow("page-marks.json");
});
