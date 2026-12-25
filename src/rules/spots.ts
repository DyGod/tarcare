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
}
export interface SpotsAnswer {
  spots: Spot[];
  // No spot has the slug that was asked for, but at least one goes by the name in it.
  named?: true;
}

// How likely someone is to mean it. The lowest comes first.
export const TIER = { city: 1, town: 2, known: 3, barangay: 4, other: 5 } as const;
export type Tier = (typeof TIER)[keyof typeof TIER];
// `keys` is every name of the spot, as `spotKeys` writes them, with the one we show first.
export type FoundSpot = Spot & { tier: Tier; keys: string };

export const MOST_TYPED = 100;
export const MOST_SHOWN = 10;

// Words that people add or leave out without meaning another spot, as in "malapit ako sa Cubao".
const OPTIONAL = new Set(
  "THE OF AND A AN IN NEAR BARANGAY SA NG NASA MALAPIT AKO KAMI DITO PO".split(" "),
);
const BETWEEN = " ; ";

const spell = (word: string) => (/^(BRGY|BGY)$/.test(word) ? "BARANGAY" : spellOut(word));

export const isEnough = (typed: string) => typedWords(typed).join("").length >= 2;

// Every name of a spot in one line of plain words, for the database to search.
export const spotKeys = (names: string[]) =>
  [...new Set(names.flatMap((name) => [name, name.replaceAll("-", "")]))]
    .map((name) => typedWords(name).map(spell).join(" "))
    .filter((key, i, all) => key && all.indexOf(key) === i)
    .join(BETWEEN);

export interface Typed {
  whole: string[];
  // The last word may be unfinished. "sta" can become "station" or stand for "santa".
  last: string[];
}

export function readTyped(typed: string): Typed {
  const written = typedWords(typed);
  const needed = written.filter((word) => !OPTIONAL.has(spell(word)));
  // Alone, "an" or "sa" is the start of a name and not a word to leave out.
  const kept = needed.length ? needed : written.slice(-1);
  const last = kept.at(-1);
  return {
    whole: kept.slice(0, -1).map(spell),
    last: last === undefined ? [] : [...new Set([last, spell(last)])],
  };
}

// Rows are stored most important first, so the first ones found are the ones worth ranking.
export const FIND_SPOTS =
  "SELECT keys, name, area, slug, tier, kind, place, lat, lon FROM spots WHERE spots MATCH ? ORDER BY rowid LIMIT 100";

const wordsIn = (part: string) => part.toUpperCase().split("-").map(spell);

// What the database looks for, given a slug. The slugs themselves have no index, so looking for one
// would read every row.
export function matchingSlug(slug: string): string {
  const [name = "", ...area] = slug.split(",");
  const all = (parts: string[]) =>
    parts
      .flatMap(wordsIn)
      .map((word) => `"${word}"`)
      .join(" AND ");
  // A number only tells two spots apart, and is no part of the area.
  const around = area.filter((part) => !/^\d+$/.test(part));
  return `keys : (${all([name])})${around.length ? ` AND area_keys : (${all(around)})` : ""}`;
}

const withoutKeys = ({ keys: _keys, tier: _tier, ...spot }: FoundSpot): Spot => spot;

// Only the spot that has the slug, or the only city or town with that full name, as in "pasig-city".
// Never one that is like it.
export function pickSlug(slug: string, found: FoundSpot[]): SpotsAnswer {
  const exact = found.find((spot) => spot.slug === slug);
  if (exact) return { spots: [withoutKeys(exact)] };
  const [name = ""] = slug.split(",");
  const key = wordsIn(name).join(" ");
  const named = found.filter(({ keys }) => keys.split(BETWEEN).includes(key));
  const [town, ...others] = named.filter(({ tier }) => tier <= TIER.town);
  const [shown = ""] = town?.keys.split(BETWEEN) ?? [];
  // Its other names can also be those of a province, as with "bulacan".
  if (town && !others.length && (key === shown || key === `${shown} CITY`))
    return { spots: [withoutKeys(town)] };
  return { spots: [], ...(named.length > 0 && { named: true }) };
}

type Rank = [far: number, tier: Tier, lesser: number];
const compare = (a: Rank, b: Rank) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

// The database has already found every typed word somewhere.
function rankOf({ whole, last }: Typed, key: string, isShown: boolean, tier: Tier): Rank {
  const isLast = (word: string | undefined) =>
    word !== undefined && last.some((start) => word.startsWith(start));
  const all = key.split(" ");
  const needed = all.filter((word) => !OPTIONAL.has(word));
  const name = needed.length ? needed : all;
  const hidden = isShown ? 0 : 2;
  if (name.every((word) => whole.includes(word) || last.includes(word))) return [0, tier, hidden];
  if (whole.every((word, i) => name[i] === word) && isLast(name[whole.length]))
    return [1, tier, hidden];
  if (whole.every((word) => name.includes(word)) && name.some(isLast))
    // People say "Trinoma", and the map says "Ayala Malls TriNoma".
    return [tier <= TIER.known ? 1 : 2, tier, hidden + 1];
  return [3, tier, 0];
}

// Takes the spots that match, most important first, and returns the few to show.
export const rankSpots = (typed: Typed, found: FoundSpot[]): Spot[] =>
  found
    .map((spot) => {
      const { keys, tier } = spot;
      const ranks = keys.split(BETWEEN).map((key, i) => rankOf(typed, key, i === 0, tier));
      return { spot, rank: ranks.reduce((a, b) => (compare(b, a) < 0 ? b : a)) };
    })
    .sort((a, b) => compare(a.rank, b.rank))
    .slice(0, MOST_SHOWN)
    .map(({ spot }) => withoutKeys(spot));

const isSpot = (value: unknown): value is Spot =>
  isObject(value) &&
  isPoint(value) &&
  typeof value.name === "string" &&
  typeof value.area === "string" &&
  typeof value.slug === "string" &&
  (value.kind === "hospital" || value.kind === "place");

export const isSpotsAnswer = (value: unknown): value is SpotsAnswer =>
  isObject(value) && Array.isArray(value.spots) && value.spots.every(isSpot);
