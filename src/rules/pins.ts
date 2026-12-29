import { distanceKm } from "./distance.ts";
import { shortKind, type FoundNearby, type NearbyPlace } from "./nearby.ts";

export interface Pin {
  place: NearbyPlace;
  // The same as in the list. Null when the place is not in it.
  number: number | null;
  isEr: boolean;
  // How many earlier pins stand at the same position. This one goes above those.
  floor: number;
}

// Two hospitals this close are one point on the map until someone zooms in all the way.
const SAME_KM = 0.05;

// The places of the list in its order, then the nearest ER and a closer infirmary if not in it.
export function pinsFor(
  places: NearbyPlace[],
  { er, infirmary }: Pick<FoundNearby, "er" | "infirmary">,
): Pin[] {
  const others = [er, infirmary].filter(
    (one): one is NearbyPlace => one !== null && places.every(({ id }) => id !== one.id),
  );
  return [...places, ...others].map((place, i, all) => ({
    place,
    number: i < places.length ? i + 1 : null,
    isEr: place.id === er.id,
    floor: all.slice(0, i).filter((one) => distanceKm(one, place) < SAME_KM).length,
  }));
}

export const pinText = ({ place, number, isEr }: Pin) =>
  [number, isEr ? "ER" : place.kind === "infirmary" ? shortKind(place) : null]
    .filter((part) => part !== null)
    .join(" ");

const MOST_FRAMED = 4;
const LEAST_REACH_KM = 2;

// Those the map shows at first, and then the same with fewer of the near ones each time, for when they
// do not fit. At last the nearest ER is there without them. All pins at once would put the near ones on
// top of each other.
export function firstPins(pins: Pin[]): Pin[][] {
  const reach = Math.max((pins[0]?.place.km ?? 0) * 2.5, LEAST_REACH_KM);
  return Array.from({ length: MOST_FRAMED + 1 }, (_, i) =>
    pins.filter(
      ({ place, number, isEr }) =>
        isEr || number === null || (number <= MOST_FRAMED - i && place.km <= reach),
    ),
  );
}

// What the map shows with one that is chosen: the nearest ER too, and then without it, for when it does
// not fit. An ER that is farther away would only make the map less close.
export function withEr(pin: Pin, pins: Pin[]): Pin[][] {
  const er = pins.find((one) => one.isEr && one !== pin && one.place.km <= pin.place.km);
  return er ? [[pin, er], [pin]] : [[pin]];
}
