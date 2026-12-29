import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { SITE } from "../../src/data/site.ts";
import { BUILT_FROM, type BuiltFrom } from "../built/why-not.ts";
import { changedPages, MARKS, readMarks, type Marks } from "./marks.ts";

// The site shows it in a file with this name. It is no secret: with it, someone can only ask search engines
// to read our pages again. See "IndexNow" in docs/plan.md.
export const KEY = "dce1bf0b2be14da49f0cf47d1d10ddec";

export const LIVE = {
  served: SITE,
  // It passes everything on to Bing and the others.
  indexNow: "https://api.indexnow.org/indexnow",
  dist: "dist",
  kept: ".cache/pages-before.json",
  pauseMs: 3_000,
  waitMs: 30_000,
};
export type Where = typeof LIVE;

const inTime = () => ({ signal: AbortSignal.timeout(20_000) });
const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

// Stops unless what is built is for tarcare.com.
function builtMarks({ dist }: Where): Marks {
  const file = join(dist, BUILT_FROM);
  if (!existsSync(file)) throw new Error("Nothing is built.");
  const { site, sample } = readJson(file) as BuiltFrom;
  if (site !== "live") throw new Error(`This build is for the ${site} site, not for tarcare.com.`);
  if (sample) throw new Error("This build has the made-up listings.");
  return readMarks(readJson(join(dist, MARKS)));
}

async function servedMarks({ served }: Where): Promise<Marks> {
  const answer = await fetch(new URL(MARKS, served), inTime());
  // From before we had this file, so every page counts as new.
  if (answer.status === 404) return {};
  if (!answer.ok) throw new Error(`${served} answered ${answer.status} for ${MARKS}.`);
  return readMarks(await answer.json());
}

// Run it before the deploy, because after that nobody can ask what tarcare.com had.
export async function remember(where: Where): Promise<string> {
  // One from an earlier deploy would name the wrong pages.
  rmSync(where.kept, { force: true });
  builtMarks(where);
  const before = await servedMarks(where);
  mkdirSync(dirname(where.kept), { recursive: true });
  writeFileSync(where.kept, JSON.stringify(before));
  return `IndexNow: noted the ${Object.keys(before).length} pages of now, to compare after the deploy.`;
}

// What a deploy of this build would send.
export async function preview(where: Where): Promise<string> {
  const now = builtMarks(where);
  const changed = changedPages(await servedMarks(where), now);
  return [
    ...changed.map((address) => SITE + address),
    `IndexNow would get ${changed.length} addresses. Nothing was sent.`,
  ].join("\n");
}

// A new version can take a moment to be everywhere.
async function isServed(now: Marks, where: Where): Promise<boolean> {
  const end = Date.now() + where.waitMs;
  do {
    if (isDeepStrictEqual(await servedMarks(where), now)) return true;
    await setTimeout(where.pauseMs);
  } while (Date.now() < end);
  return false;
}

export async function send(where: Where): Promise<string> {
  const now = builtMarks(where);
  if (!existsSync(where.kept))
    throw new Error("Nobody noted which pages tarcare.com had before the deploy.");
  const changed = changedPages(readMarks(readJson(where.kept)), now);
  if (changed.length) {
    if (!(await isServed(now, where))) throw new Error("tarcare.com does not show this build.");
    const answer = await fetch(where.indexNow, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: new URL(SITE).host,
        key: KEY,
        urlList: changed.map((address) => SITE + address),
      }),
      ...inTime(),
    });
    if (!answer.ok) throw new Error(`It answered ${answer.status} to ${changed.length} addresses.`);
  }
  // IndexNow asks not to get the same change twice. After a failure it stays, for another try.
  rmSync(where.kept);
  return changed.length
    ? `IndexNow: sent ${changed.length} changed addresses.`
    : "IndexNow: no page changed, so nothing was sent.";
}
