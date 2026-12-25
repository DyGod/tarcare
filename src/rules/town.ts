import { distanceKm, type Point } from "./distance.ts";
import { HMOS, type Hmo } from "./hmos.ts";
import { count, countPlaces, listed, nameOf, type Hospital } from "./hospital.ts";
import type { Listing } from "./listings.ts";
import { AROUND, isOwnProvince, pageOfProvince } from "./province.ts";
import { slugOf, words } from "./words.ts";

// As on the page of its province: "Metro Manila" and "Pasig City".
export interface TownName {
  province: string;
  town: string;
}

// A town with a page of its own.
export interface Town extends TownName {
  places: Hospital[];
  // The slug of its spot, and the point that the site measures from when someone types its name.
  near: string;
  center: Point;
  outside: (Hospital & { km: number })[];
}

export const townOf = ({ province, town }: TownName): TownName => ({
  province,
  // "Ermita, Manila" is a part of a city.
  town: isOwnProvince(province) ? province : (town.split(", ").at(-1) ?? town),
});

export const isSameTown = (a: TownName, b: TownName) =>
  a.province === b.province && a.town === b.town;

// A city that is in no province already has a page as one.
export const pageOfTown = ({ province, town }: TownName) =>
  pageOfProvince(province) + (town === province ? "" : `${slugOf(town)}/`);

// Nobody has to be told where the cities of Metro Manila are.
const fullName = ({ province, town }: TownName) =>
  [town, "Metro Manila"].includes(province) ? town : `${town}, ${province}`;

const isHospital = ({ kind }: Hospital) => kind === "hospital";
const isKnown = ({ listings }: Hospital) => listings.length > 0;
const isKnownHospital = (place: Hospital) => isHospital(place) && isKnown(place);

// With fewer, the page would say little that the others do not.
const LEAST_KNOWN = 3;

// How many more hospitals must list an HMO before the town can get a page. The list of an HMO does not
// count, because we may have to take it off the site.
export const moreNeeded = (places: Hospital[]) =>
  Math.max(
    0,
    LEAST_KNOWN -
      places.filter(
        (place) => isHospital(place) && place.listings.some(({ source }) => source !== "hmo"),
      ).length,
  );

export function aboutTown(name: TownName, places: Hospital[]): string {
  const known = places.filter(isKnownHospital).length;
  const all = `We list ${countPlaces(places)} in ${fullName(name)}.`;
  if (known) return `${all} We know at least one HMO at ${known} of the hospitals.`;
  const hospitals = places.filter(isHospital).length;
  const where = places.some(isKnown)
    ? `at the ${hospitals === 1 ? "hospital" : "hospitals"}`
    : "there";
  return `${all} We do not know yet which HMOs are accepted ${where}.`;
}

// As many as search engines show.
const MOST_NAMED = 3;

export const headingOfTown = (name: TownName, places: Hospital[]) =>
  `Hospitals in ${fullName(name)}${places.some(isKnownHospital) ? " and the HMOs they list" : ""}`;

export const titleOfTown = (name: TownName, places: Hospital[]) =>
  headingOfTown(name, places) + (places.some(isKnownHospital) ? "" : ": levels and phone numbers");

export function descriptionOfTown(name: TownName, places: Hospital[]): string {
  const hospitals = places.filter(isHospital);
  const known = hospitals.filter(isKnown);
  if (!known.length) return aboutTown(name, places);
  const hmos = byHmo(known).map(({ hmo }) => hmo.name);
  const others = hmos.length - MOST_NAMED;
  const named = [...hmos.slice(0, MOST_NAMED), ...(others > 0 ? [count(others, "other HMO")] : [])];
  return `Hospitals in ${fullName(name)} that list ${listed(named)}. We know at least one HMO at ${known.length} of the ${count(hospitals.length, "hospital")}, and say when we checked.`;
}

// The hospitals that can treat the most come first, and infirmaries last.
export const inOrder = (places: Hospital[]) =>
  places.toSorted((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name));

// Only the HMOs that at least one place lists.
export const byHmo = (places: Hospital[]): { hmo: Hmo; places: Hospital[] }[] =>
  HMOS.map((hmo) => ({
    hmo,
    places: inOrder(places.filter(({ listings }) => listings.some((one) => one.hmo === hmo.id))),
  })).filter(({ places }) => places.length > 0);

export const daysOf = (listings: Listing[]): { day: string; hmos: string[] }[] =>
  [...Map.groupBy(listings, ({ checked }) => checked)]
    .map(([day, its]) => ({ day, hmos: its.map(nameOf) }))
    .sort((a, b) => b.day.localeCompare(a.day));

const MOST_OUTSIDE = 3;

export const nearestOutside = (town: TownName, center: Point, every: Hospital[]): Town["outside"] =>
  every
    .flatMap((place) =>
      isHospital(place) && place.at && !isSameTown(townOf(place), town)
        ? [{ ...place, km: distanceKm(center, place.at) }]
        : [],
    )
    .sort((a, b) => a.km - b.km)
    .slice(0, MOST_OUTSIDE);

const plain = (name: string) =>
  words(name.replace(/ \(.*?\)/g, ""))
    .filter((word) => word !== "CITY")
    .join(" ");

// PhilHealth and the map write some names in different ways, so there may be none.
export function spotOf<T extends { name: string; area: string; others: string[] }>(
  { province, town }: TownName,
  towns: T[],
): T | null {
  // The map has Davao City only under its region.
  const areas = isOwnProvince(province) ? [AROUND[province], "Davao Region"] : [province];
  const [found, another] = towns.filter(
    ({ name, area, others }) =>
      areas.includes(area) && [name, ...others].map(plain).includes(plain(town)),
  );
  return found && !another ? found : null;
}
