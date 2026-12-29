import type { Point } from "./distance.ts";
import { isObject, isPoint } from "./nearby.ts";
import { spellOut, typedWords } from "./words.ts";

// Somewhere a person can name instead of sharing a location.
export interface Spot extends Point {
  name: string;
  // The city or town and the province, which tell two spots with the same name apart.
  area: string;
  // What an address calls it, which no other spot has: "pasig", "cubao,quezon-city", or the number of a
  // hospital. See tools/database/spots.ts.
  slug: string;
  kind: "hospital" | "place";
  // Its number in data/places.json, when it is one of our places.
  place?: number | null;
  // 1 when its name alone does not say which one it is. See `sharedNames` in src/rules/slugs.ts.
  shared?: 1 | null;
}
export interface SpotsAnswer {
  spots: Spot[];
  // No spot has the slug that was asked for, but at least one goes by the name in it.
  named?: true;
}

// How likely someone is to mean it. The lowest comes first.
export const TIER = { city: 1, town: 2, known: 3, barangay: 4, other: 5 } as const;
export type Tier = (typeof TIER)[keyof typeof TIER];

export const MOST_TYPED = 100;

// Between two names in one line. No name has it.
export const BETWEEN = " ; ";

type Titled = Pick<Spot, "name" | "area" | "shared">;
export const nameWithArea = ({ name, area, shared }: Titled) =>
  shared ? `${name}, ${area}` : name;

export const spell = (word: string) => (/^(BRGY|BGY)$/.test(word) ? "BARANGAY" : spellOut(word));

export const isEnough = (typed: string) => typedWords(typed).join("").length >= 2;

// Every name of a spot in one line of plain words, for the database to search.
export const spotKeys = (names: string[]) =>
  [...new Set(names.flatMap((name) => [name, name.replaceAll("-", "")]))]
    .map((name) => typedWords(name).map(spell).join(" "))
    .filter((key, i, all) => key && all.indexOf(key) === i)
    .join(BETWEEN);

const isSpot = (value: unknown): value is Spot =>
  isObject(value) &&
  isPoint(value) &&
  typeof value.name === "string" &&
  typeof value.area === "string" &&
  typeof value.slug === "string" &&
  (value.kind === "hospital" || value.kind === "place");

export const isSpotsAnswer = (value: unknown): value is SpotsAnswer =>
  isObject(value) && Array.isArray(value.spots) && value.spots.every(isSpot);
