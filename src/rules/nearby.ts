import { isCovered } from "./area.ts";
import { distanceKm, type Point } from "./distance.ts";
import type { Phone } from "./phone.ts";

export interface Place extends Point {
  id: number;
  name: string;
  kind: "hospital" | "infirmary";
  level: number | null;
  town: string;
  phone: Phone | null;
  // The day we checked that it lists the HMO asked about. Null when we do not know that it does.
  checked: string | null;
}
export type NearbyPlace = Place & { km: number };
export type NearbyAnswer =
  // Outside the area we list, even when a listed place is near across the water.
  | { covered: false; places: []; er: null; infirmary: null }
  | {
      covered: true;
      // Only matches. When there is none, the nearest places of any kind.
      places: NearbyPlace[];
      // The closest hospital with an ER for anyone, whatever its HMOs, however far it is.
      er: NearbyPlace;
      // The closest infirmary, when it is closer and the ER is far. It may help first.
      infirmary: NearbyPlace | null;
    };
export type FoundNearby = Extract<NearbyAnswer, { covered: true }>;

export const REACH_KM = 50;
const MOST_SHOWN = 20;
// Beyond this, often across the sea, the person should also know of a closer infirmary.
export const FAR_ER_KM = 25;

export const isMatch = ({ checked }: Pick<Place, "checked">) => checked !== null;

// At the same distance a match goes first, then the lowest number, so the order never changes.
const byDistance = (places: Place[], at: Point): NearbyPlace[] =>
  places
    .map((place) => ({ ...place, km: distanceKm(at, place) }))
    .sort((a, b) => a.km - b.km || Number(isMatch(b)) - Number(isMatch(a)) || a.id - b.id);

// Hospitals for one kind of illness, where someone who is hurt or cannot breathe would lose time. By
// number, because neither PhilHealth's list nor its levels say it. The owner decides each one.
const NOT_AN_ER = new Set([
  567, // National Center for Mental Health, Mandaluyong
]);

export const isEr = ({ id, kind }: Pick<Place, "id" | "kind">) =>
  kind === "hospital" && !NOT_AN_ER.has(id);

// Takes every place we have, because the nearest ER can be far. `except` is a place they already know.
// It leaves only the list, and is still the nearest ER when it is.
export function findNearby(at: Point, every: Place[], except?: number): NearbyAnswer {
  if (!isCovered(at)) return { covered: false, places: [], er: null, infirmary: null };
  const known = byDistance(every, at);
  const near = known.filter(({ id, km }) => km <= REACH_KM && id !== except);
  const er = known.find(isEr);
  if (!er) throw new Error("There is no hospital to show as the nearest ER.");
  const closest = known.find(({ kind }) => kind === "infirmary");
  const infirmary = er.km > FAR_ER_KM && closest && closest.km < er.km ? closest : null;
  const matches = near.filter(isMatch);
  const places = (matches.length ? matches : near).slice(0, MOST_SHOWN);
  return { covered: true, places, er, infirmary };
}

// True when the nearest ER needs its own buttons above the list, because it is not first in it.
export const isPinned = (er: Pick<Place, "id">, [first]: Pick<Place, "id">[]) =>
  first?.id !== er.id;

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export function isPoint(value: unknown): value is Point {
  if (!isObject(value)) return false;
  const { lat, lon } = value;
  // NaN and Infinity fail these comparisons too.
  return (
    typeof lat === "number" &&
    typeof lon === "number" &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  );
}

const isNearbyPlace = (value: unknown): value is NearbyPlace =>
  isObject(value) &&
  isPoint(value) &&
  typeof value.id === "number" &&
  typeof value.name === "string" &&
  typeof value.town === "string" &&
  (value.kind === "hospital" || value.kind === "infirmary") &&
  (value.level === null || typeof value.level === "number") &&
  (value.phone === null ||
    (isObject(value.phone) &&
      typeof value.phone.show === "string" &&
      typeof value.phone.dial === "string")) &&
  typeof value.km === "number" &&
  (value.checked === null || typeof value.checked === "string");

export function isNearbyAnswer(value: unknown): value is NearbyAnswer {
  if (!isObject(value) || !Array.isArray(value.places) || !value.places.every(isNearbyPlace))
    return false;
  const { covered, er, infirmary } = value;
  if (covered !== true) return covered === false;
  return (
    isNearbyPlace(er) &&
    er.kind === "hospital" &&
    (infirmary === null || (isNearbyPlace(infirmary) && infirmary.kind === "infirmary"))
  );
}

export function kindLabel({ kind, level }: Pick<Place, "kind" | "level">): string {
  return kind === "infirmary" ? "Infirmary" : `Level ${level ?? "not known"}`;
}

// The same for where there is little room. Kind.astro has the whole word for screen readers.
export function shortKind({ kind, level }: Pick<Place, "kind" | "level">): string {
  return kind === "infirmary" ? "Inf" : `L${level ?? "?"}`;
}
