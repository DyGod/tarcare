import { isObject } from "../../src/rules/nearby.ts";

interface Numbered {
  number: number;
  name: string;
  street: string | null;
  town: string;
  province: string;
}

// What a person decided about a number whose place is no longer in PhilHealth's list as it was. `now`
// is the line of the place that it goes on with, or null when the place is gone.
export interface Decision {
  number: number;
  listed: string;
  now: string | null;
}

export function readDecisions(file: unknown): Decision[] {
  const isDecision = (one: unknown): one is Decision =>
    isObject(one) &&
    Number.isSafeInteger(one.number) &&
    typeof one.listed === "string" &&
    (one.now === null || typeof one.now === "string");
  if (!Array.isArray(file) || !file.every(isDecision))
    throw new Error("data/place-numbers.json is damaged. data/README.md says what goes in it.");
  if (new Set(file.map(({ number }) => number)).size < file.length)
    throw new Error("data/place-numbers.json has a number twice.");
  return file;
}

const nameAndTown = ({ name, town, province }: Numbered) => [name, town, province].join("\n");
// Tells every place apart, also two buildings of one hospital in the same town.
export const lineOf = ({ name, street, town, province }: Numbered) =>
  [name, street, town, province].filter(Boolean).join(" | ");

export interface Kept<T> {
  places: T[];
  // Places that got a number of their own.
  fresh: T[];
  // Numbers that nobody has decided about. While there is one, `places` is not to be used.
  lost: Numbered[];
  // The numbers of other places that PhilHealth lists now.
  found: number[];
}

// PhilHealth counts its list anew each time, so one more hospital moves all that come after it. Our
// listings, edits and the addresses of the pages go by number, so a place keeps the one it had. A
// number is never used again, or an old link would show another hospital. `others` are the places that
// PhilHealth did not list. They count in the same way, but may stay out of its list.
export function keepNumbers<T extends Numbered>(
  listed: T[],
  before: Numbered[],
  decisions: Decision[],
  others: Numbered[] = [],
): Kept<T> {
  const known = [...before, ...others];
  const gone = new Map(
    decisions.filter(({ now }) => now === null).map(({ number, listed }) => [number, listed]),
  );
  const isGone = ({ number, name }: Numbered) => gone.get(number) === name;
  const numbers = new Map<T, number>();
  const taken = new Set<number>();
  const give = (place: T, number: number) => {
    numbers.set(place, number);
    taken.add(number);
  };
  // Only when there is one on each side. Two that look the same are for a person to tell apart.
  const pair = (keyOf: (place: Numbered) => string) => {
    const had = Map.groupBy(known, keyOf);
    for (const [key, [place, another]] of Map.groupBy(listed, keyOf)) {
      const [one, other] = had.get(key) ?? [];
      if (!place || another || numbers.has(place)) continue;
      if (one && !other && !taken.has(one.number) && !isGone(one)) give(place, one.number);
    }
  };
  // First, because a person may know that the same name is now on another building.
  const lines = new Map(listed.map((place) => [lineOf(place), place]));
  const names = new Map(known.map(({ number, name }) => [number, name]));
  for (const { number, listed: name, now } of decisions) {
    const place = now === null ? undefined : lines.get(now);
    // A place that was gone may be back, and then a person can give it its number again.
    if (!place || numbers.has(place) || taken.has(number)) continue;
    if ((names.get(number) ?? name) === name) give(place, number);
  }
  pair(lineOf);
  pair(nameAndTown);

  const fresh = listed.filter((place) => !numbers.has(place));
  const lost = before.filter((place) => !taken.has(place.number) && !isGone(place));
  let last = Math.max(0, ...[...known, ...decisions].map(({ number }) => number));
  for (const place of fresh) numbers.set(place, ++last);
  return {
    places: listed.map((place) => ({ ...place, number: numbers.get(place) ?? 0 })),
    fresh,
    lost,
    found: others.map(({ number }) => number).filter((number) => taken.has(number)),
  };
}
