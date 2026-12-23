import type { Point } from "./distance.ts";
import type { FoundNearby, NearbyPlace } from "./nearby.ts";

/** A place on the map. */
export interface Pin {
  place: NearbyPlace;
  /** The same as in the list. Null when the place is not in it. */
  number: number | null;
  isEr: boolean;
}

/** The places of the list in its order, then the nearest ER and a closer infirmary if not in it. */
export function pinsFor(
  places: NearbyPlace[],
  { er, infirmary }: Pick<FoundNearby, "er" | "infirmary">,
): Pin[] {
  const others = [er, infirmary].filter(
    (one): one is NearbyPlace => one !== null && places.every(({ id }) => id !== one.id),
  );
  return [...places, ...others].map((place, i) => ({
    place,
    number: i < places.length ? i + 1 : null,
    isEr: place.id === er.id,
  }));
}

export const pinText = ({ place, number, isEr }: Pin) =>
  [number, isEr ? "ER" : place.kind === "infirmary" ? "Infirmary" : null]
    .filter((part) => part !== null)
    .join(" ");

const MOST_FRAMED = 4;
const LEAST_REACH_KM = 2;

/** What the map shows at first. All pins at once would put the near ones on top of each other. */
export function firstView(at: Point, pins: Pin[]): Point[] {
  const reach = Math.max((pins[0]?.place.km ?? 0) * 2.5, LEAST_REACH_KM);
  const framed = pins.filter(
    ({ place, number, isEr }) =>
      isEr || number === null || (number <= MOST_FRAMED && place.km <= reach),
  );
  return [at, ...framed.map(({ place }) => place)];
}
