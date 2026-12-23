import { distanceKm, type Point } from "./distance.ts";

export interface Place extends Point {
  id: number;
  name: string;
  kind: "hospital" | "infirmary";
  level: number | null;
  town: string;
  phone: { show: string; dial: string } | null;
}
export type NearbyPlace = Place & { km: number };
export interface NearbyAnswer {
  /** False when nothing is near enough, so the person is outside the area we cover. */
  covered: boolean;
  places: NearbyPlace[];
}

export const REACH_KM = 50;
const MOST_SHOWN = 20;

export function nearby(places: Place[], at: Point): NearbyAnswer {
  const near = places
    .map((place) => ({ ...place, km: distanceKm(at, place) }))
    .filter(({ km }) => km <= REACH_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, MOST_SHOWN);
  return { covered: near.length > 0, places: near };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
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
  isPoint(value) &&
  "name" in value &&
  typeof value.name === "string" &&
  "town" in value &&
  typeof value.town === "string" &&
  "km" in value &&
  typeof value.km === "number";

export function isNearbyAnswer(value: unknown): value is NearbyAnswer {
  return (
    isObject(value) &&
    typeof value.covered === "boolean" &&
    Array.isArray(value.places) &&
    value.places.every(isNearbyPlace)
  );
}

export function kindLabel({ kind, level }: Pick<Place, "kind" | "level">): string {
  return kind === "infirmary" ? "Infirmary" : `Level ${level ?? "not known"}`;
}
