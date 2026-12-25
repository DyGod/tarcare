import { withoutUnchecked, type ListedPlace } from "../rules/listed.ts";
import { everyPlace } from "./places.ts";

interface Site {
  // The file of listings. The real ones are private, so they are not in this repo.
  listings: string;
  // Whether it shows the likely map positions that nobody has checked. Such a pin could send someone the
  // wrong way.
  unchecked: boolean;
  // How wrangler reaches its database.
  database: string[];
  // Makes its pages and its database again from the same files.
  deploy: string;
}

// What each site may show. Its pages, its database and the check before a deploy all follow this.
const SITES = {
  // https://tarcare.com, without the own list of an HMO that has not agreed.
  live: {
    listings: "admin/data/live-listings.json",
    unchecked: false,
    database: ["--remote", "--env", ""],
    deploy: "pnpm deploy:live",
  },
  // https://dev.tarcare.com
  dev: {
    listings: "admin/data/listings.json",
    unchecked: true,
    database: ["--remote", "--env", "dev"],
    deploy: "pnpm deploy:dev",
  },
  // This computer and the tests, with the made-up listings.
  local: {
    listings: "data/sample-listings.json",
    unchecked: true,
    database: ["--local"],
    deploy: "pnpm deploy:dev",
  },
} satisfies Record<string, Site>;
export type SiteName = keyof typeof SITES;

function read(name: string): Site & { name: SiteName } {
  if (!Object.hasOwn(SITES, name))
    throw new Error(`FOR_SITE is "${name}". It can be ${Object.keys(SITES).join(", ")}.`);
  return { name: name as SiteName, ...SITES[name as SiteName] };
}

// The site that this run is for.
export const site = read(process.env.FOR_SITE ?? "local");

// Every place, as a site may show it. One whose position it may not show has none here, so nothing that
// comes after can show it either.
export const placesOn = (name: SiteName, places = everyPlace()): ListedPlace[] =>
  SITES[name].unchecked ? places : withoutUnchecked(places);
