import type { Point } from "./distance.ts";
import { HMOS, hmoOf, type Hmo } from "./hmos.ts";
import { asShown, isMapped, type ListedPlace } from "./listed.ts";
import type { Listing } from "./listings.ts";
import { readableName } from "./names.ts";
import { kindLabel, type Place } from "./nearby.ts";
import { areaOf, isOwnProvince, partOf, provinceOf } from "./province.ts";

// Goes by number, so that no correction of the name changes the address.
export const pageOf = (place: number) => `/hospitals/${place}/`;

// The same page, short enough to send. public/_redirects leads it there.
export const shortLinkOf = (place: number) => `/h/${place}`;

export const directionsTo = ({ lat, lon }: Point) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat}%2C${lon}`;

// For a place whose point we do not know. Google may know it, and a search never claims that we do.
export const mapSearchFor = ({ name, area }: { name: string; area: string }) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${area}`)}`;

export interface Hospital extends Omit<Place, keyof Point | "checked"> {
  street: string | null;
  // "Pasig City, Metro Manila"
  area: string;
  province: string;
  part: ReturnType<typeof partOf>;
  owner: "government" | "private" | null;
  // Its own one. Null when we know of none.
  website: string | null;
  // Null when we do not know it. A wrong point would be worse.
  at: Point | null;
  // Whether that point is right beyond doubt.
  isSure: boolean;
  listings: Listing[];
}

const orderOf = ({ hmo }: Listing) => HMOS.findIndex(({ id }) => id === hmo);

// `all` may hold the listings of other places too.
export function hospitalFrom(place: ListedPlace, all: Listing[]): Hospital {
  return {
    ...asShown(place),
    // PhilHealth has some with two commas after each other.
    street: place.street && readableName(place.street.replace(/,(\s*,)+/g, ",")),
    area: areaOf(place),
    province: provinceOf(place),
    part: partOf(place),
    owner: place.owner ?? null,
    website: place.website ?? null,
    at: isMapped(place) ? { lat: place.lat, lon: place.lon } : null,
    isSure: place.position === "sure",
    listings: all
      .filter((one) => one.place === place.number)
      .sort((a, b) => orderOf(a) - orderOf(b)),
  };
}

export const nameOf = ({ hmo }: Pick<Listing, "hmo">) => hmoOf(hmo)?.name ?? hmo;

// Follows "From".
export function sourceOf(listing: Pick<Listing, "hmo" | "source">): string {
  switch (listing.source) {
    case "website":
      return "the hospital's website";
    case "hmo":
      return `${nameOf(listing)}'s own list`;
    case "call":
      return "a call to the hospital";
    case "report":
      return "a visitor's update";
  }
}

// The same in one or two words, for a listing without a page to open. Follows the day we checked.
export const SHORT_SOURCES = {
  hmo: "from the HMO",
  call: "by phone",
  report: "from a visitor",
} satisfies Record<Exclude<Listing["source"], "website">, string>;

const MOST_CARDS = 4;

// The HMOs whose cards show in a list of places, and how many more there are. One without a card of its
// own only counts, unless no other has one.
export function previewOf(listings: Listing[]): { shown: Hmo[]; more: number } {
  const hmos = listings.map(({ hmo }) => hmoOf(hmo)).filter((hmo) => hmo !== null);
  const own = hmos.filter(({ main }) => main).slice(0, MOST_CARDS);
  const shown = own.length ? own : hmos.slice(0, 1);
  return { shown, more: hmos.length - shown.length };
}

export const kindOf = (place: Pick<Place, "kind" | "level">) =>
  kindLabel(place) + (place.kind === "hospital" ? " hospital" : "");

export const count = (many: number, one: string, more = `${one}s`) =>
  `${many.toLocaleString("en-US")} ${many === 1 ? one : more}`;

export const listed = (parts: string[]) => new Intl.ListFormat("en-GB").format(parts);

// A name for each page that no other page has, as short as it can be. Search engines cut a long title
// off. The province is only for towns with one name, and the end of the street for two buildings.
export function labelsOf(hospitals: Hospital[]): Map<number, string> {
  const ways: ((hospital: Hospital) => string)[] = [
    ({ name, town }) => `${name}, ${town}`,
    ({ name, area }) => `${name}, ${area}`,
    ({ name, street, town }) => [name, street?.split(", ").at(-1), town].filter(Boolean).join(", "),
  ];
  const labels = new Map<number, string>();
  for (const way of ways)
    for (const [label, [one, another]] of Map.groupBy(
      hospitals.filter(({ id }) => !labels.has(id)),
      way,
    ))
      if (one && !another) labels.set(one.id, label);
  return labels;
}

// "HMOs" comes first, because people search for it and only the start of a long title shows.
export function titleOf({ listings, phone, at }: Hospital, label: string): string {
  if (listings.length) return `HMOs at ${label}`;
  return `${label}: ${listed([...(phone ? ["phone"] : []), at ? "directions" : "address"])}`;
}

// As many as search engines show.
export const MOST_NAMED = 3;

export function descriptionOf(hospital: Hospital): string {
  const { name, kind, area, phone, listings } = hospital;
  if (!listings.length)
    return `${name} is ${kind === "infirmary" ? "an infirmary" : `a ${kindOf(hospital)}`} in ${area}. We do not know yet which HMOs it takes, so ${phone ? `call and ask: ${phone.show}` : "ask before you go"}.`;
  const named = listings.slice(0, MOST_NAMED).map(nameOf);
  const others = listings.length - named.length;
  return `${name} in ${area} lists ${count(listings.length, "HMO")}: ${listed([...named, ...(others ? [`${others} more`] : [])])}. See where each one comes from and the day we checked.`;
}

export const newestDay = (listings: Listing[]): string | null =>
  listings
    .map(({ checked }) => checked)
    .sort()
    .at(-1) ?? null;

// For search engines. It says only what the page shows, so no HMO, and the map point only of a place with
// a picture of the map.
export function dataOf(
  { id, name, kind, phone, street, town, province, at, website }: Hospital,
  site: URL,
  hasPicture = false,
) {
  const geo = hasPicture &&
    at && { geo: { "@type": "GeoCoordinates", latitude: at.lat, longitude: at.lon } };
  return {
    "@context": "https://schema.org",
    // There is no word for an infirmary, and it is not a hospital.
    "@type": kind === "hospital" ? "Hospital" : "MedicalOrganization",
    name,
    url: new URL(pageOf(id), site).href,
    // The address above is our own page about it, and this is its own.
    ...(website && { sameAs: website }),
    ...(phone && { telephone: phone.dial }),
    address: {
      "@type": "PostalAddress",
      ...(street && { streetAddress: street }),
      addressLocality: town,
      ...(!isOwnProvince(province) && { addressRegion: province }),
      addressCountry: "PH",
    },
    // Only a place has a point there, and an infirmary is an organization.
    ...(geo && (kind === "hospital" ? geo : { location: { "@type": "Place", ...geo } })),
  };
}

export function countPlaces(places: Hospital[]): string {
  const hospitals = places.filter(({ kind }) => kind === "hospital").length;
  const others = places.length - hospitals;
  return listed([
    ...(hospitals ? [count(hospitals, "hospital")] : []),
    ...(others ? [count(others, "infirmary", "infirmaries")] : []),
  ]);
}

export function aboutProvince(province: string, places: Hospital[]): string {
  const hospitals = places.filter(({ kind }) => kind === "hospital");
  // "Ermita, Manila" is a part of a city and not one more town.
  const towns = new Set(places.map(({ town }) => town.split(", ").at(-1))).size;
  const where = `in ${province}${towns > 1 ? `, in ${towns} cities and towns` : ""}`;
  const all = `We list ${countPlaces(places)} ${where}`;
  if (!hospitals.length) return `${all}, and no hospital.`;
  const highest = Math.max(...hospitals.map(({ level }) => level ?? 0));
  const best = hospitals.filter(({ level }) => level === highest);
  const level =
    hospitals.length === 1
      ? `${places.length > 1 ? "The hospital" : "It"} is Level ${highest}.`
      : best.length === hospitals.length
        ? `All of the hospitals are Level ${highest}.`
        : best.length <= MOST_NAMED
          ? `The highest level is Level ${highest}: ${listed(best.map(({ name, town }) => `${name} in ${town}`))}.`
          : `${best.length} of the hospitals are Level ${highest}, the highest level here.`;
  return `${all}. ${level}`;
}
