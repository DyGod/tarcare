import { createHash } from "node:crypto";
import { isObject } from "../../src/rules/nearby.ts";

// This file in the build is public, so that the next deploy can see from any computer what this one had.
export const MARKS = "page-marks.json";
// The address of each page, with a mark of what it says.
export type Marks = Record<string, string>;

const HEAD =
  /<title>[^<]*|<meta name="description"[^>]*|<link rel="canonical"[^>]*|<script type="application\/ld\+json">[^<]*/g;

// Only what a page says and where it leads. A new style, script or foot changes the file of every page
// and nothing that is worth reading again.
export function markOfPage(html: string): string {
  const main = /<main[^]*<\/main>/.exec(html)?.[0];
  if (!main) throw new Error("A page without a <main> says nothing to mark.");
  const text = main.replace(/<script[^]*?<\/script>/g, "").replace(/<[^>]*>/g, "");
  const said = [
    ...(html.match(HEAD) ?? []),
    ...(main.match(/ (?:href|datetime)="[^"]*"/g) ?? []),
    text.replace(/\s+/g, ""),
  ];
  return createHash("sha256").update(JSON.stringify(said)).digest("hex").slice(0, 16);
}

export function readMarks(file: unknown): Marks {
  if (!isObject(file)) throw new Error(`${MARKS} is not a list of pages.`);
  return Object.fromEntries(
    Object.entries(file).map(([address, mark]) => {
      // So that nothing but a page of ours is ever sent.
      if (!/^\/(?:[a-z0-9-]+\/)*$/.test(address) || typeof mark !== "string")
        throw new Error(`${MARKS} has a line that is no page: ${JSON.stringify(address)}.`);
      return [address, mark];
    }),
  );
}

// New, changed and gone.
export const changedPages = (before: Marks, now: Marks): string[] =>
  Object.keys({ ...before, ...now })
    .filter((address) => before[address] !== now[address])
    .sort();
