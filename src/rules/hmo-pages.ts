import { HMOS, type Hmo } from "./hmos.ts";
import { countPlaces, fromWords, listed, type Hospital } from "./hospital.ts";
import { formatDay, type Listing } from "./listings.ts";
import { inOrder, townOf } from "./town.ts";
import { slugOf } from "./words.ts";

// Only the 8 with a button of their own get a page. The others would have too little to say.
export const MAIN_HMOS = HMOS.filter(({ main }) => main);

export const HMO_INDEX = "/hmo/";
export const pageOfHmo = ({ id }: Pick<Hmo, "id">) => `${HMO_INDEX}${id}/`;

// A place and its listing of this HMO. There is only one, because a place lists an HMO once.
export interface Entry {
  place: Hospital;
  listing: Listing;
}

type Source = Listing["source"];
type Named = Pick<Hmo, "name">;

export const entriesOf = (hmo: Pick<Hmo, "id">, hospitals: Hospital[]): Entry[] =>
  hospitals.flatMap((place) => {
    const listing = place.listings.find(({ hmo: id }) => id === hmo.id);
    return listing ? [{ place, listing }] : [];
  });

export const newestDayOfHmo = (entries: Entry[]): string | null =>
  entries
    .map(({ listing }) => listing.checked)
    .sort()
    .at(-1) ?? null;

// Ties go in this order, so that a page never changes between two builds.
const SOURCES: Source[] = ["hmo", "website", "call", "report"];

function countedSources(entries: Entry[]): [Source, number][] {
  const counts = Map.groupBy(entries, ({ listing }) => listing.source);
  return SOURCES.flatMap((source): [Source, number][] => {
    const found = counts.get(source);
    return found ? [[source, found.length]] : [];
  }).sort((a, b) => b[1] - a[1] || SOURCES.indexOf(a[0]) - SOURCES.indexOf(b[0]));
}

// On these pages "its own list" would be taken for the hospital's, so the HMO is named.
const wordsOfSource = (source: Source, hmo: Named, many: boolean) =>
  source === "hmo"
    ? `from ${hmo.name}'s own list`
    : fromWords({ key: source, many, isRest: false });

const isOneSource = (entries: Entry[]) => countedSources(entries).length === 1;

// One source for all of a list, said in the words of that list, or nothing when it has none.
function allFrom(hmo: Named, entries: Entry[]): string {
  const [[source] = []] = countedSources(entries);
  if (!source) return "";
  return entries.length === 1
    ? `It is ${wordsOfSource(source, hmo, false)}.`
    : `All of them are ${wordsOfSource(source, hmo, true)}.`;
}

// Where the listings of the whole page come from. When most are from the list of the HMO, it says that
// TarCare is still not that HMO.
export function sourcesOfHmo(hmo: Named, entries: Entry[]): string {
  const counted = countedSources(entries);
  if (!counted.length) return "";
  const isMostOwn =
    entries.filter(({ listing }) => listing.source === "hmo").length * 2 > entries.length;
  const said = isOneSource(entries)
    ? allFrom(hmo, entries)
    : `${isMostOwn ? `Most of them are from ${hmo.name}'s own list. ` : ""}By source: ${listed(
        counted.map(([source, many]) => `${many} ${wordsOfSource(source, hmo, true)}`),
      )}.`;
  return isMostOwn ? `${said} TarCare is still not ${hmo.name}.` : said;
}

export interface HmoGroup {
  id: string;
  // A province, or a city of Metro Manila.
  name: string;
  title: string;
  entries: Entry[];
  // "2 hospitals and 1 infirmary"
  count: string;
  // Where its places come from, when the page has not said it already. Empty when it has.
  note: string;
  // The source of the places that carry no mark, or null when none has one.
  usual: Source | null;
}

function noteOf(
  hmo: Named,
  entries: Entry[],
  isPageOne: boolean,
): Pick<HmoGroup, "note" | "usual"> {
  if (isPageOne) return { note: "", usual: null };
  if (isOneSource(entries)) return { note: allFrom(hmo, entries), usual: null };
  const usual = countedSources(entries)[0]?.[0] ?? "report";
  return {
    note: `Places without a mark are ${wordsOfSource(usual, hmo, true)}. The others say where theirs is from.`,
    usual,
  };
}

// The words on a place that comes from another source than the rest of its group.
export const markOf = (
  { usual }: Pick<HmoGroup, "usual">,
  { listing }: Entry,
  hmo: Named,
): string | null =>
  usual && listing.source !== usual ? wordsOfSource(listing.source, hmo, false) : null;

const IN_METRO_MANILA = "Metro Manila";

// Metro Manila by city, and every other place by province. The cities come first, then A to Z.
export function groupsOfHmo(hmo: Hmo, hospitals: Hospital[]): HmoGroup[] {
  const all = entriesOf(hmo, hospitals);
  const isPageOne = isOneSource(all);
  const isCity = ({ place }: Entry) => place.province === IN_METRO_MANILA;
  const groups = Map.groupBy(all, (entry) =>
    isCity(entry) ? townOf(entry.place).town : entry.place.province,
  );
  return [...groups]
    .map(([name, entries]) => ({ name, entries, isCity: entries.some(isCity) }))
    .sort((a, b) => Number(b.isCity) - Number(a.isCity) || a.name.localeCompare(b.name))
    .map(({ name, entries }) => {
      const order = inOrder(entries.map(({ place }) => place));
      const sorted = entries.toSorted((a, b) => order.indexOf(a.place) - order.indexOf(b.place));
      const places = sorted.map(({ place }) => place);
      return {
        id: slugOf(name),
        name,
        title: `${hmo.name} ${places.some(({ kind }) => kind === "hospital") ? "hospitals" : "infirmaries"} in ${name}`,
        entries: sorted,
        count: countPlaces(places),
        ...noteOf(hmo, sorted, isPageOne),
      };
    });
}

export const titleOfHmo = ({ name }: Named) => `${name} accredited hospitals by area: TarCare`;

export const headingOfHmo = ({ name }: Named) => `${name} accredited hospitals we know of`;

const WHERE = "in Luzon, Cebu and the Davao Region";

// What stands before "Call first." in the first lines.
export function aboutHmo({ name }: Named, entries: Entry[]): string {
  const day = newestDayOfHmo(entries);
  if (!day)
    return `We do not know yet which hospitals ${WHERE} list ${name}. This is not ${name}'s own page. A plan can still exclude a hospital.`;
  const one = entries.length === 1;
  return `We know ${countPlaces(entries.map(({ place }) => place))} ${WHERE} that ${one ? "lists" : "list"} ${name}. We last checked ${one ? "it" : "one"} on ${formatDay(day, null, "long")}. This is not ${name}'s own page, and the list is not complete. A plan can still exclude a hospital.`;
}

export function descriptionOfHmo({ name }: Named, entries: Entry[]): string {
  if (!entries.length)
    return `We do not know yet which hospitals list ${name}. TarCare is not ${name}: call first.`;
  return `Hospitals and infirmaries that list ${name}: ${countPlaces(entries.map(({ place }) => place))}, by province and city, with phone numbers and the day we checked each. TarCare is not ${name}.`;
}
