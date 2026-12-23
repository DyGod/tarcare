import { roundKm } from "./distance.ts";
import { hmoOf } from "./hmos.ts";
import { formatDay, isDay } from "./listings.ts";
import { isNearbyAnswer, isObject, type FoundNearby, type NearbyPlace } from "./nearby.ts";
import type { Spot } from "./spots.ts";

/** A place someone typed, by name, or "here" for the position of their phone. */
export type Named = Pick<Spot, "name" | "area"> | "here";

/** The last answer, kept on the phone for when there is no signal. */
export interface Last {
  /** When it came, as an ISO time. */
  at: string;
  /** What it answers. Without an HMO, it was a search for only the nearest ER. */
  hmo: string | null;
  spot: Named;
  answer: FoundNearby;
}

/**
 * The position is left out, and distances are only as exact as the screen shows them. Exact ones to
 * a few hospitals would give the position away.
 */
export function toLast(hmo: string | null, spot: Named, answer: FoundNearby, now: Date): Last {
  const rounded = (place: NearbyPlace) => ({ ...place, km: roundKm(place.km) });
  return {
    at: now.toISOString(),
    hmo,
    spot: spot === "here" ? spot : { name: spot.name, area: spot.area },
    answer: {
      covered: true,
      places: hmo ? answer.places.map(rounded) : [],
      er: rounded(answer.er),
      infirmary: answer.infirmary && rounded(answer.infirmary),
    },
  };
}

const isNamed = (value: unknown): value is Named =>
  value === "here" ||
  (isObject(value) && typeof value.name === "string" && typeof value.area === "string");

const isDated = ({ checked }: NearbyPlace) => checked === null || isDay(checked);

/** What was saved can be broken, or come from an older version of the site. */
export function readLast(value: unknown): Last | null {
  if (!isObject(value)) return null;
  const { at, spot, answer } = value;
  const hmo = value.hmo === null ? null : hmoOf(value.hmo)?.id;
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return null;
  // An HMO that we no longer know must not turn into a search for the ER.
  if (hmo === undefined || !isNamed(spot)) return null;
  if (!isNearbyAnswer(answer) || !answer.covered || !answer.places.every(isDated)) return null;
  return { at, hmo, spot, answer };
}

/** `spot` is null when they could not name one, because finding places needs a signal too. */
export function isAnswerTo(last: Last, hmo: string | null, spot: Named | null): boolean {
  // Whatever the HMO, each answer has the nearest ER.
  if (hmo !== null && hmo !== last.hmo) return false;
  if (spot === null || spot === "here" || last.spot === "here")
    return spot === null || spot === last.spot;
  return spot.name === last.spot.name && spot.area === last.spot.area;
}

/** "22 Dec, 9:40 pm" */
export function formatSaved(at: string, now: Date): string {
  const time = new Date(at).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila",
  });
  return `${formatDay(at, now)}, ${time.replace(/\s/, "\u00a0").toLowerCase()}`;
}
