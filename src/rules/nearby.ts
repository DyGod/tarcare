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
  | { covered: false; places: []; er: null; infirmary: null }
  | {
      covered: true;
      /** Only matches. When there is none, the nearest places of any kind. */
      places: NearbyPlace[];
      /** The closest hospital whatever its HMOs, however far it is. */
      er: NearbyPlace;
      /** The closest infirmary, when it is closer and the ER is far. It may help first. */
      infirmary: NearbyPlace | null;
    };

/** Where places are read from. Reading every place is slow, so it is only for remote spots. */
export interface Source {
  inBox: (box: ReturnType<typeof boxAround>) => Promise<Place[]>;
  everyPlace: () => Promise<Place[]>;
}

export const REACH_KM = 50;
const MOST_SHOWN = 20;
/** Beyond this, often across the sea, the person should also know of a closer infirmary. */
const FAR_ER_KM = 25;

export const isMatch = ({ checked }: Pick<Place, "checked">) => checked !== null;

/** At the same distance a match goes first, then the lowest number, so the order never changes. */
const byDistance = (places: Place[], at: Point): NearbyPlace[] =>
  places
    .map((place) => ({ ...place, km: distanceKm(at, place) }))
    .sort((a, b) => a.km - b.km || Number(isMatch(b)) - Number(isMatch(a)) || a.id - b.id);

const isHospital = ({ kind }: Place) => kind === "hospital";

export async function findNearby(at: Point, from: Source): Promise<NearbyAnswer> {
  if (!isCovered(at)) return { covered: false, places: [], er: null, infirmary: null };
  // The corners of the box are further away than a hospital just outside its sides could be.
  const near = byDistance(await from.inBox(boxAround(at, REACH_KM)), at).filter(
    ({ km }) => km <= REACH_KM,
  );
  const known = near.some(isHospital) ? near : byDistance(await from.everyPlace(), at);
  const er = known.find(isHospital);
  if (!er) throw new Error("There is no hospital to show as the nearest ER.");
  const [closest] = known;
  const infirmary = er.km > FAR_ER_KM && closest && closest.km < er.km ? closest : null;
  const matches = near.filter(isMatch);
  const places = (matches.length ? matches : near).slice(0, MOST_SHOWN);
  return { covered: true, places, er, infirmary };
}

/** True when the nearest ER needs its own buttons above the list, because it is not first in it. */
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
