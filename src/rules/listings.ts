import { hmoOf } from "./hmos.ts";
import { isObject } from "./nearby.ts";

/** Where a listing came from: the hospital's own website, the HMO's list, a call or a visitor. */
type Source =
  { source: "website"; page: string } | { source: "hmo" | "call" | "report"; page: null };

/** One record that a place accepts one HMO. `place` is its number in data/places.json. */
export type Listing = Source & {
  place: number;
  hmo: string;
  /** The day it was last seen or said, as 2026-12-22. */
  checked: string;
};

export function isDay(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const day = new Date(`${value}T00:00:00Z`);
  // 30 February becomes 2 March, so the day must come back as it went in.
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

const isListing = (value: unknown): value is Listing =>
  isObject(value) &&
  Number.isInteger(value.place) &&
  hmoOf(value.hmo) !== null &&
  isDay(value.checked) &&
  (value.source === "website"
    ? typeof value.page === "string" && /^https?:\/\//.test(value.page)
    : ["hmo", "call", "report"].includes(String(value.source)) && value.page === null);

/** Checks a file of listings. A wrong one could send someone to the wrong hospital, so it stops. */
export function readListings(file: unknown, now = new Date()): Listing[] {
  if (!Array.isArray(file)) throw new Error("A file of listings must be a list.");
  const seen = new Set<string>();
  // A later day can only be a typing mistake, and would make an old listing look new for years.
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  return file.map((one: unknown, i) => {
    const pair = isListing(one) ? `${one.place} ${one.hmo}` : "";
    if (!isListing(one) || one.checked > today || seen.has(pair))
      throw new Error(
        `This is wrong or twice in the file, at listing ${i + 1}: ${JSON.stringify(one)}`,
      );
    seen.add(pair);
    return one;
  });
}

/** "22 Dec", with the year when it is not this one, or always when nobody knows when it is read. */
export function formatDay(day: string, now: Date | null): string {
  const year = (date: Date) =>
    date.toLocaleDateString("en-GB", { year: "numeric", timeZone: "Asia/Manila" });
  const date = new Date(day);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Manila",
    ...(now && year(date) === year(now) ? {} : { year: "numeric" }),
  });
}
