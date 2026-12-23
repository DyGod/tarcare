import { isCovered } from "./area.ts";
import { boxAround, distanceKm, type Point } from "./distance.ts";

export interface Place extends Point {
  id: number;
  name: string;
  kind: "hospital" | "infirmary";
  level: number | null;
  town: string;
  phone: { show: string; dial: string } | null;
  /** The day we checked that it lists the HMO asked about. Null when we do not know that it does. */
  checked: string | null;
}
export type NearbyPlace = Place & { km: number };
export type NearbyAnswer =
  /** Outside the area we list, even when a listed place is near across the water. */
  | { covered: false; places: []; er: null }
  | {
      covered: true;
      /** Only matches. When there is none, the nearest places of any kind. */
      places: NearbyPlace[];
      /** The closest hospital whatever its HMOs, however far it is. */
      er: NearbyPlace;
    };

/** Where places are read from. Reading every hospital is slow, so it is only for remote spots. */
export interface Source {
  inBox: (box: ReturnType<typeof boxAround>) => Promise<Place[]>;
  everyHospital: () => Promise<Place[]>;
}

export const REACH_KM = 50;
const MOST_SHOWN = 20;

export const isMatch = ({ checked }: Pick<Place, "checked">) => checked !== null;

const byDistance = (places: Place[], at: Point): NearbyPlace[] =>
  places.map((place) => ({ ...place, km: distanceKm(at, place) })).sort((a, b) => a.km - b.km);

const firstHospital = (sorted: NearbyPlace[]) => sorted.find(({ kind }) => kind === "hospital");

export async function findNearby(at: Point, from: Source): Promise<NearbyAnswer> {
  if (!isCovered(at)) return { covered: false, places: [], er: null };
  // The corners of the box are further away than a hospital just outside its sides could be.
  const near = byDistance(await from.inBox(boxAround(at, REACH_KM)), at).filter(
    ({ km }) => km <= REACH_KM,
  );
  const er = firstHospital(near) ?? firstHospital(byDistance(await from.everyHospital(), at));
  if (!er) throw new Error("There is no hospital to show as the nearest ER.");
  const matches = near.filter(isMatch);
  return { covered: true, places: (matches.length ? matches : near).slice(0, MOST_SHOWN), er };
}

/**
 * True when the nearest ER needs its own place above the list. That is when it is closer than the
 * first match, but also when the first match is an infirmary and the ER does not list the HMO.
 */
export const isPinned = (er: Pick<Place, "id">, places: Pick<Place, "id">[]) =>
  !places.some(({ id }) => id === er.id);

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
  isPoint(value) &&
  "id" in value &&
  typeof value.id === "number" &&
  "name" in value &&
  typeof value.name === "string" &&
  "town" in value &&
  typeof value.town === "string" &&
  "km" in value &&
  typeof value.km === "number" &&
  "checked" in value &&
  (value.checked === null || typeof value.checked === "string");

export function isNearbyAnswer(value: unknown): value is NearbyAnswer {
  if (!isObject(value) || !Array.isArray(value.places) || !value.places.every(isNearbyPlace))
    return false;
  const { covered, er } = value;
  return covered === true ? isNearbyPlace(er) && er.kind === "hospital" : covered === false;
}

export function kindLabel({ kind, level }: Pick<Place, "kind" | "level">): string {
  return kind === "infirmary" ? "Infirmary" : `Level ${level ?? "not known"}`;
}
