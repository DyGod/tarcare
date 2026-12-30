import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { hospitalFrom, type Hospital } from "../rules/hospital.ts";
import type { ListedPlace } from "../rules/listed.ts";
import { readListings, type Listing } from "../rules/listings.ts";
import type { Town, TownName } from "../rules/town.ts";
import { everyPlace } from "./places.ts";
import { placesOn, type Site, type SiteName } from "./site.ts";
import { TOWN_LIST, townNamesIn, withPlaces } from "./towns.ts";

// What a site is made from: our files, or what the admin has.
export interface Files {
  places: ListedPlace[];
  listings: Listing[];
  // Those with a page of their own.
  towns: TownName[];
}

export interface Shown extends Omit<Files, "towns"> {
  site: SiteName;
  // Also those that are not on the map yet, because people look for them by name.
  hospitals: Hospital[];
  towns: Town[];
}

// Everything that a site shows. Its pages, its database and the marks of both are made from this, and
// the admin makes it from what it has, to say what a deploy would change.
export function shownOn(site: SiteName, { places: every, listings, towns }: Files): Shown {
  const places = placesOn(site, every);
  const hospitals = places.map((place) => hospitalFrom(place, listings));
  return {
    site,
    places,
    listings,
    hospitals,
    towns: towns.map((one) => withPlaces(one, hospitals)),
  };
}

// The same for pages of hospitals and towns that show the same, whatever made them.
export const markOfPages = ({ hospitals, towns }: Shown) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        hospitals,
        towns.map(({ province, town, near, center }) => [province, town, near, center]),
      ]),
    )
    .digest("hex");

function listingsIn(file: string): Listing[] {
  if (!existsSync(file))
    throw new Error(
      `There is no file of listings at "${file}". The real ones are private: \`pnpm listings\` in admin/ makes those of dev, and \`pnpm listings:live\` those of tarcare.com.`,
    );
  return readListings(JSON.parse(readFileSync(file, "utf8")));
}

export const filesFor = ({ listings }: Pick<Site, "listings">, townList = TOWN_LIST): Files => ({
  places: everyPlace(),
  listings: listingsIn(listings),
  towns: townNamesIn(townList),
});
