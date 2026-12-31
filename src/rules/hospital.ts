import { distanceKm, type Point } from "./distance.ts";
import { HMOS, hmoOf, type Hmo } from "./hmos.ts";
import { asShown, isMapped, type ListedPlace } from "./listed.ts";
import { formatDay, type Listing } from "./listings.ts";
import { readableName } from "./names.ts";
import { kindLabel, REACH_KM, type Place } from "./nearby.ts";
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
  // Whether PhilHealth lists it as a hospital or an infirmary.
  inPhilHealth: boolean;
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
    inPhilHealth: !place.isOther,
    website: place.website ?? null,
    at: isMapped(place) ? { lat: place.lat, lon: place.lon } : null,
    isSure: place.position === "sure",
    listings: all
      .filter((one) => one.place === place.number)
      .sort((a, b) => orderOf(a) - orderOf(b)),
  };
}

const nameOf = ({ hmo }: Pick<Listing, "hmo">) => hmoOf(hmo)?.name ?? hmo;

const MOST_SOURCED = 3;

interface Group<Key> {
  key: Key;
  who: string;
  many: boolean;
  isRest: boolean;
}

// The HMOs of each group in words. The largest group comes last, as "the others", when its names would
// take much room. The names of all are in the list above.
function nameGroups<Key>(groups: Map<Key, Listing[]>): Group<Key>[] {
  const all = [...groups];
  const [largest] = all.toSorted(([, a], [, b]) => b.length - a.length);
  const rest = all.length > 1 && largest && largest[1].length > MOST_SOURCED ? largest : null;
  const named = all
    .filter((one) => one !== rest)
    .map(([key, its]) => ({
      key,
      who: listed(its.map(nameOf)),
      many: its.length > 1,
      isRest: false,
    }));
  return rest ? [...named, { key: rest[0], who: "the others", many: true, isRest: true }] : named;
}

export function fromWords({ key, many, isRest }: Omit<Group<Listing["source"]>, "who">): string {
  switch (key) {
    case "website":
      return "from the hospital's website";
    case "hmo":
      return `from ${isRest ? "the HMOs' own lists" : many ? "their own lists" : "its own list"}`;
    case "call":
      return "from a call to the hospital";
    case "report":
      return many ? "from visitors' updates" : "from a visitor's update";
  }
}

// Where the listings of one hospital come from, said once for all of them, and each page to open.
export function sourcesOf(listings: Listing[]) {
  const kinds = nameGroups(Map.groupBy(listings, ({ source }) => source));
  const pages = nameGroups(
    Map.groupBy(
      listings.filter((one) => one.source === "website"),
      ({ page }) => page,
    ),
  );
  const [kind, another] = kinds;
  return {
    said:
      kind?.many && !another
        ? `All ${fromWords({ ...kind, isRest: true })}.`
        : kinds
            .map((one) => `${one.isRest ? "The others" : one.who}: ${fromWords(one)}.`)
            .join(" "),
    links: pages.map(({ key, who }) => ({
      page: key,
      words: `See the hospital's list${pages.length > 1 ? `: ${who}` : " of HMOs"}`,
    })),
  };
}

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

// Search engines cut a title longer than this.
const MOST_TITLE = 60;

// The title of each page: "HMOs" first, because people search for it and only the start of a long title
// shows. What goes first when it is too long is the end, then the town. A name is never cut, and the town
// stays when another place has the same name, because it tells them apart.
export function titlesOf(hospitals: Hospital[]): Map<number, string> {
  const labels = labelsOf(hospitals);
  const named = Map.groupBy(hospitals, ({ name }) => name);
  return new Map(
    hospitals.map(({ id, name, listings, phone, at }) => {
      const label = labels.get(id) ?? name;
      const whole = listings.length ? `HMOs at ${label}` : label;
      const tries = listings.length
        ? [whole]
        : [
            `${label}: ${listed([...(phone ? ["phone"] : []), at ? "directions" : "address"])}`,
            label,
          ];
      const bare = listings.length ? `HMOs at ${name}` : name;
      const isOnly = named.get(name)?.length === 1;
      return [id, tries.find(({ length }) => length <= MOST_TITLE) ?? (isOnly ? bare : whole)];
    }),
  );
}

// As many as search engines show.
export const MOST_NAMED = 3;
// Of short names, with nothing in front of them.
const MOST_DESCRIBED = 5;

export function descriptionOf(hospital: Hospital): string {
  const { name, kind, area, phone, listings } = hospital;
  if (!listings.length)
    return `${name} is ${kind === "infirmary" ? "an infirmary" : `a ${kindOf(hospital)}`} in ${area}. We do not know yet which HMOs it takes, so ${phone ? `call and ask: ${phone.show}` : "ask before you go"}.`;
  const named = listings.slice(0, MOST_DESCRIBED).map(nameOf);
  const others = listings.length - named.length;
  // The HMOs first, because the end is cut off and the title has the name too. Without the name here,
  // two hospitals of one town could have the same words.
  return `Lists ${count(listings.length, "HMO")}: ${listed([...named, ...(others ? [`${others} more`] : [])])}. ${name}, ${kind === "infirmary" ? "an infirmary" : `a ${kindOf(hospital)}`} in ${area}. ${phone ? `Call ${phone.show}` : "Ask"} before you go.`;
}

export const newestDay = (listings: Listing[]): string | null =>
  listings
    .map(({ checked }) => checked)
    .sort()
    .at(-1) ?? null;

// What a page starts with, short enough to be quoted whole. With days that differ, it never says that all
// were checked on the newest one.
export function answerOf({ name, area, listings }: Hospital): string {
  const where = `${name} in ${area}`;
  if (!listings.length) return `We do not know yet which HMOs ${where} accepts.`;
  const days = [...new Set(listings.map(({ checked }) => checked))].sort();
  const [first, last] = [days.at(0), days.at(-1)].map((day) => formatDay(day ?? "", null, "long"));
  return `${where} lists ${count(listings.length, "HMO")}. ${
    days.length > 1
      ? `We checked them between ${first} and ${last}.`
      : `We last checked on ${last}.`
  }`;
}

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

const MOST_NEARBY = 5;

// For the links from one page to others, so people and search engines can go on. Straight-line
// distances, nearest first. At the same distance the lowest number goes first, so the list never changes.
export function nearbyHospitals(
  place: Pick<Hospital, "id" | "at">,
  every: Hospital[],
): (Hospital & { km: number })[] {
  const { at } = place;
  if (!at) return [];
  return every
    .flatMap((other) =>
      other.kind === "hospital" && other.at && other.id !== place.id
        ? [{ ...other, km: distanceKm(at, other.at) }]
        : [],
    )
    .filter(({ km }) => km <= REACH_KM)
    .sort((a, b) => a.km - b.km || a.id - b.id)
    .slice(0, MOST_NEARBY);
}
