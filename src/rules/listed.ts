import { isCovered } from "./area.ts";
import type { Point } from "./distance.ts";
import { readableName } from "./names.ts";
import { isObject, isPoint, type Place } from "./nearby.ts";
import { phoneOf } from "./phone.ts";

// A place as data/places.json has it.
export interface ListedPlace {
  number: number;
  name: string;
  kind: "hospital" | "infirmary";
  level: number | null;
  owner?: "government" | "private" | null;
  phone: string | null;
  street: string | null;
  town: string;
  province: string;
  region: string;
  lat: number | null;
  lon: number | null;
  // The thing on OpenStreetMap that it was matched with, such as "w980647982".
  osm: string | null;
  osmName: string | null;
  position: "sure" | "check" | "missing" | "no town";
  // Not in that file, but in data/websites.json. See websites.ts.
  website?: string;
}

export type MappedPlace = ListedPlace & Point;

// The places we can put on the map. "check" is a likely position that nobody has checked.
export const isMapped = (place: ListedPlace): place is MappedPlace =>
  place.position === "sure" || place.position === "check";

// A place in our own words, the same in the database and on its page.
export function asShown(place: ListedPlace): Omit<Place, keyof Point | "checked"> {
  const { number, name, kind, level, town, phone, region } = place;
  return {
    id: number,
    name: readableName(name),
    kind,
    level,
    town: readableName(town),
    phone: phoneOf(phone ?? "", region.startsWith("NATIONAL")),
  };
}

// Where a pin came from. The file is public, so it never names a person.
export const PIN_FROM = {
  map: "OpenStreetMap",
  overture: "Overture Maps",
  website: "The hospital's own website",
  call: "A call to the hospital",
  visit: "A visit",
} as const;

type Pin =
  | {
      position: "sure" | "check";
      lat: number;
      lon: number;
      osm: string | null;
      osmName: string | null;
      from: keyof typeof PIN_FROM;
    }
  // Takes a wrong pin away. A wrong one is worse than none.
  | { position: "missing" };

// Only the fields that are here are changed.
export interface PlaceEdit {
  number: number;
  // The name in places.json when it was edited. A new list may have another one at this number.
  listed: string;
  name?: string;
  // Null is an infirmary.
  level?: number | null;
  phone?: string | null;
  street?: string | null;
  town?: string;
  pin?: Pin;
}

const MOST_LETTERS = 200;
export const isLine = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim() !== "" &&
  value.length <= MOST_LETTERS &&
  !/\p{C}/u.test(value);
const orNull = (is: (value: unknown) => boolean) => (value: unknown) => value === null || is(value);

function isPin(value: unknown): boolean {
  if (!isObject(value)) return false;
  const { position, osm, osmName, from, ...rest } = value;
  if (position === "missing") return Object.keys(value).length === 1;
  return (
    (position === "sure" || position === "check") &&
    isPoint(rest) &&
    isCovered(rest) &&
    Object.keys(rest).length === 2 &&
    (osm === null || (typeof osm === "string" && /^[nwr]\d+$/.test(osm))) &&
    (osmName === null || isLine(osmName)) &&
    typeof from === "string" &&
    Object.hasOwn(PIN_FROM, from)
  );
}

const FIELDS: Record<keyof PlaceEdit, (value: unknown) => boolean> = {
  number: Number.isSafeInteger,
  listed: isLine,
  name: isLine,
  level: orNull((value) => value === 1 || value === 2 || value === 3),
  phone: orNull(isLine),
  street: orNull(isLine),
  town: isLine,
  pin: isPin,
};

const isEdit = (value: unknown): value is PlaceEdit =>
  isObject(value) &&
  "number" in value &&
  "listed" in value &&
  Object.entries(value).every(
    ([field, one]) => Object.hasOwn(FIELDS, field) && FIELDS[field as keyof PlaceEdit](one),
  );

// Checks data/place-edits.json. A wrong pin could send someone the wrong way, so it stops.
export function readPlaceEdits(file: unknown): PlaceEdit[] {
  if (!Array.isArray(file)) throw new Error("A file of place edits must be a list.");
  const seen = new Set<number>();
  return file.map((one: unknown, i) => {
    if (!isEdit(one) || seen.has(one.number))
      throw new Error(
        `This is wrong or twice in the file, at edit ${i + 1}: ${JSON.stringify(one)}`,
      );
    seen.add(one.number);
    return one;
  });
}

const NO_PIN = { lat: null, lon: null, osm: null, osmName: null };
// Every field of a position, so that nothing of the old one stays.
function at(pin: Pin) {
  const { position, lat, lon, osm, osmName } = { ...NO_PIN, ...pin };
  return { position, lat, lon, osm, osmName };
}

export const withoutUnchecked = (places: ListedPlace[]): ListedPlace[] =>
  places.map((place) =>
    place.position === "check" ? { ...place, ...at({ position: "missing" }) } : place,
  );

// Stops when a number has another name now, or what we keep could move to another place.
export function checkNumbers(
  places: Pick<ListedPlace, "number" | "name">[],
  kept: Pick<PlaceEdit, "number" | "listed">[],
  file: string,
) {
  const names = new Map(places.map(({ number, name }) => [number, name]));
  for (const { number, listed } of kept)
    if (names.get(number) !== listed)
      throw new Error(
        `${file} has ${number} as "${listed}", but data/places.json now has "${names.get(number) ?? "nothing"}" there. Give it the right number and name, or delete it.`,
      );
}

// The places with what people changed laid on top, so that making places.json again loses nothing.
export function withEdits(places: ListedPlace[], edits: PlaceEdit[]): ListedPlace[] {
  checkNumbers(places, edits, "data/place-edits.json");
  const changes = new Map(edits.map((edit) => [edit.number, edit]));
  return places.map((place) => {
    const change = changes.get(place.number);
    if (!change) return place;
    const { name, level, phone, street, town } = { ...place, ...change };
    const edited = {
      ...place,
      name,
      level,
      phone,
      street,
      town,
      ...(change.pin && at(change.pin)),
    };
    return { ...edited, kind: edited.level === null ? "infirmary" : "hospital" };
  });
}
