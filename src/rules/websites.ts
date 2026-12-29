import { checkNumbers, hasAll, isAddress, isLine, type ListedPlace } from "./listed.ts";
import { isDay, manilaDay } from "./listings.ts";

export interface Website {
  number: number;
  // The name in places.json. A new list may have another one at this number.
  listed: string;
  website: string;
  from: "overture" | "openstreetmap" | "search";
  // The day we looked at it, as 2026-12-28.
  checked: string;
}

const isWebsite = hasAll<Website>({
  number: Number.isSafeInteger,
  listed: isLine,
  website: isAddress,
  from: (value) => ["overture", "openstreetmap", "search"].includes(String(value)),
  checked: isDay,
});

// Checks data/websites.json. We send people there, so a wrong one stops.
export function readWebsites(
  file: unknown,
  places: Pick<ListedPlace, "number" | "name">[],
  now = new Date(),
): Website[] {
  if (!Array.isArray(file)) throw new Error("A file of websites must be a list.");
  const seen = new Set<number>();
  const today = manilaDay(now);
  const websites = file.map((one: unknown, i) => {
    if (!isWebsite(one) || one.checked > today || seen.has(one.number))
      throw new Error(
        `This is wrong or twice in the file, at website ${i + 1}: ${JSON.stringify(one)}`,
      );
    seen.add(one.number);
    return one;
  });
  checkNumbers(places, websites, "data/websites.json");
  return websites;
}

export function withWebsites(places: ListedPlace[], websites: Website[]): ListedPlace[] {
  const known = new Map(websites.map(({ number, website }) => [number, website]));
  return places.map((place) => {
    const website = known.get(place.number);
    return website ? { ...place, website } : place;
  });
}
