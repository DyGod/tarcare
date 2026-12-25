import { BETWEEN, spell, TIER, type Spot, type SpotsAnswer, type Tier } from "./spots.ts";
import { typedWords } from "./words.ts";

// Runs a query with its one value on the database that tools/database/spots.ts fills, and gives the rows.
export type RunQuery = (query: string, value: string) => Promise<unknown[]>;

// `keys` is every name of the spot, as `spotKeys` writes them, with the one we show first.
type FoundSpot = Spot & { tier: Tier; keys: string };

const MOST_SHOWN = 10;

// Words that people add or leave out without meaning another spot, as in "malapit ako sa Cubao".
const OPTIONAL = new Set(
  "THE OF AND A AN IN NEAR BARANGAY SA NG NASA MALAPIT AKO KAMI DITO PO".split(" "),
);
interface Typed {
  whole: string[];
  // The last word may be unfinished. "sta" can become "station" or stand for "santa".
  last: string[];
}

function readTyped(typed: string): Typed {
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

// Every word must be there, in any order. Words hold only letters and digits, so quotes are safe.
const matching = ({ whole, last }: Typed) =>
  [
    ...whole.map((word) => `"${word}"`),
    `(${last.map((start) => `"${start}" *`).join(" OR ")})`,
  ].join(" AND ");

// Rows are stored most important first, so the first ones found are the ones worth ranking.
const FIND_SPOTS =
  "SELECT keys, name, area, slug, tier, kind, place, lat, lon FROM spots WHERE spots MATCH ? ORDER BY rowid LIMIT 100";

const find = async (run: RunQuery, match: string) => (await run(FIND_SPOTS, match)) as FoundSpot[];

const withoutKeys = ({ keys: _keys, tier: _tier, ...spot }: FoundSpot): Spot => spot;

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
const rankSpots = (typed: Typed, found: FoundSpot[]): Spot[] =>
  found
    .map((spot) => {
      const { keys, tier } = spot;
      const ranks = keys.split(BETWEEN).map((key, i) => rankOf(typed, key, i === 0, tier));
      return { spot, rank: ranks.reduce((a, b) => (compare(b, a) < 0 ? b : a)) };
    })
    .sort((a, b) => compare(a.rank, b.rank))
    .slice(0, MOST_SHOWN)
    .map(({ spot }) => withoutKeys(spot));

// The spots that someone may mean by what they typed, the likeliest first. `isEnough` must say yes to it.
export async function findTyped(
  run: RunQuery,
  text: string,
  onlyHospitals = false,
): Promise<SpotsAnswer> {
  const typed = readTyped(text);
  const kind = onlyHospitals ? "kind : hospital AND " : "";
  const words = matching(typed);
  // Names come first, or every barangay in Rizal would push out the towns called Rizal.
  const named = await find(run, `${kind}keys : (${words})`);
  const around =
    named.length < MOST_SHOWN ? await find(run, `${kind}{keys area_keys} : (${words})`) : [];
  const found = new Map([...named, ...around].map((spot) => [spot.slug, spot]));
  return { spots: rankSpots(typed, [...found.values()]) };
}

const wordsIn = (part: string) => part.toUpperCase().split("-").map(spell);

// What the database looks for, given a slug. The slugs themselves have no index, so looking for one
// would read every row.
function matchingSlug(slug: string): string {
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

// Only the spot that has the slug, or the only city or town with that full name, as in "pasig-city".
// Never one that is like it.
function pickSlug(slug: string, found: FoundSpot[]): SpotsAnswer {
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

// The spot on the map that an address calls by this slug. A hospital goes by its number and is not looked
// for here: one with two buildings is only once among the spots.
export const findSlug = async (run: RunQuery, slug: string): Promise<SpotsAnswer> =>
  pickSlug(slug, await find(run, matchingSlug(slug)));
