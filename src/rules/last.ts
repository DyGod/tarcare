import { distanceKm, type Point } from "./distance.ts";
import { choiceOf } from "./hmos.ts";
import { formatDay, isDay } from "./listings.ts";
import {
  isNearbyAnswer,
  isObject,
  REACH_KM,
  type FoundNearby,
  type NearbyPlace,
} from "./nearby.ts";
import type { Spot } from "./spots.ts";
import { words } from "./words.ts";

// A place someone typed, by name, or "here" for the position of their phone. With `others`, they came
// from the page of this hospital, so they want others and not this one again.
export type Named = (Pick<Spot, "name" | "area" | "slug" | "shared"> & { others?: true }) | "here";

// What an address names, until we have looked up its real name. `typed` stands in for that.
export interface Unnamed {
  typed: string;
  slug: string;
  others?: true;
  // Why it has none. It is then no answer, and the page asks for another.
  status?: "unknown" | "shared";
}

export const isUnnamed = (value: unknown): value is Unnamed =>
  isObject(value) && typeof value.typed === "string" && typeof value.slug === "string";
export const statusOf = (spot: Named | Unnamed | null) =>
  isUnnamed(spot) ? spot.status : undefined;

// The last answer, kept on the phone for when there is no signal.
export interface Last {
  // When it came, as an ISO time.
  at: string;
  // What it answers. Null was a search for only the nearest ER.
  hmo: string | null;
  spot: Named;
  answer: FoundNearby;
}

// About 1 km.
const coarse = (degrees: number) => Math.round(degrees * 100) / 100;
// Which places a search shows at the end of its list depends on the exact position. So only the first
// ones are kept, and none at the edge of its reach, unless it is the only one. With 7, which
// ones they are can point to a few streets in Manila, where hospitals stand close together.
const MOST_KEPT = 6;
const FARTHEST_KEPT_KM = REACH_KM - 1;

// Exact distances to a few hospitals give away where someone was, also when each one is rounded. So
// for "here", the distances and the order are worked out again from a point on a grid of about 1 km.
// Only the choice of the nearest ER and of a closer infirmary comes from the real position, because
// those must be right. The position of a place that was typed is no secret.
export function toLast(
  hmo: string | null,
  spot: Named,
  at: Point,
  { places, er, infirmary }: FoundNearby,
  now: Date,
): Last {
  const isHere = spot === "here";
  const from = { lat: coarse(at.lat), lon: coarse(at.lon) };
  const measured = (place: NearbyPlace) => {
    const km = distanceKm(from, place);
    return { place: { ...place, km: Math.max(1, Math.round(km)) }, km };
  };
  const kept = (place: NearbyPlace) => (isHere ? measured(place).place : place);
  const again = () =>
    places
      .map(measured)
      .sort((a, b) => a.km - b.km || a.place.id - b.place.id)
      .filter(({ km }, i) => i < MOST_KEPT && (i === 0 || km <= FARTHEST_KEPT_KM))
      .map(({ place }) => place);
  return {
    at: now.toISOString(),
    hmo,
    spot: isHere
      ? spot
      : {
          name: spot.name,
          area: spot.area,
          slug: spot.slug,
          ...(spot.shared && { shared: spot.shared }),
          ...(spot.others && { others: true }),
        },
    answer: {
      covered: true,
      places: !hmo ? [] : isHere ? again() : places,
      er: kept(er),
      infirmary: infirmary && kept(infirmary),
    },
  };
}

export const isNamed = (value: unknown): value is Named =>
  value === "here" ||
  (isObject(value) &&
    typeof value.name === "string" &&
    typeof value.area === "string" &&
    typeof value.slug === "string");

const isDated = ({ checked }: NearbyPlace) => checked === null || isDay(checked);

// What was saved can be broken, or come from an older version of the site.
export function readLast(value: unknown): Last | null {
  if (!isObject(value)) return null;
  const { at, spot, answer } = value;
  const hmo = value.hmo === null ? null : choiceOf(value.hmo)?.id;
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return null;
  // An HMO that we no longer know must not turn into a search for the ER.
  if (hmo === undefined || !isNamed(spot)) return null;
  if (!isNearbyAnswer(answer) || !answer.covered || !answer.places.every(isDated)) return null;
  const { places, er, infirmary } = answer;
  // An earlier version kept distances that say too much.
  if (spot === "here" && ![...places, er, infirmary].every((one) => Number.isInteger(one?.km ?? 1)))
    return null;
  return { at, hmo, spot, answer };
}

// What someone asked for. Without a signal we only know what they typed, or what a link says, and not
// which place that is.
export type AskedSpot = Named | { typed: string; slug?: string; others?: true | undefined };

export function isAnswerTo(last: Last, hmo: string | null, spot: AskedSpot): boolean {
  // Whatever the HMO, each answer has the nearest ER.
  if (hmo !== null && hmo !== last.hmo) return false;
  if (spot === "here" || last.spot === "here") return spot === last.spot;
  // The hospital itself is missing from the answer that was for others.
  if (last.spot.others !== spot.others) return false;
  if (spot.slug !== undefined) return spot.slug === last.spot.slug;
  return "typed" in spot && words(spot.typed).join() === words(last.spot.name).join();
}

export function formatSaved(at: string, now: Date): string {
  const time = new Date(at).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila",
  });
  return `${formatDay(at, now)}, ${time.replace(/\s/, "\u00a0").toLowerCase()}`;
}
