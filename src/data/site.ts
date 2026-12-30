import { withoutUnchecked, type ListedPlace } from "../rules/listed.ts";
import { withWebsites } from "../rules/websites.ts";
import { websites } from "./websites.ts";

// What search engines know the site by, so the canonical address of every page has it, also on dev.
export const SITE = "https://tarcare.com";

export interface Site {
  name: SiteName;
  // The real ones are private, so they are not in this repo.
  listings: string;
  // Whether it shows the likely map positions that nobody has checked. Such a pin could send someone the
  // wrong way.
  unchecked: boolean;
  // How wrangler reaches its database.
  database: string[];
  deploy: string;
  // Which Turnstile widget the report form has. It is public: every visitor gets it. Its secret is only in
  // Cloudflare. See "Turnstile" in docs/plan.md.
  siteKey: string | null;
}

// One widget for both addresses.
const WIDGET = "0x4AAAAAAHFJOqegAKeKau9M";

// What each site may show. Its pages, its database and the check before a deploy all follow this.
const SITES = {
  live: {
    listings: "admin/data/live-listings.json",
    unchecked: false,
    database: ["--remote", "--env", ""],
    deploy: "pnpm deploy:live",
    siteKey: WIDGET,
  },
  dev: {
    listings: "admin/data/listings.json",
    unchecked: true,
    database: ["--remote", "--env", "dev"],
    deploy: "pnpm deploy:dev",
    siteKey: WIDGET,
  },
  local: {
    listings: "data/sample-listings.json",
    unchecked: true,
    database: ["--local"],
    deploy: "pnpm deploy:dev",
    siteKey: null,
  },
} satisfies Record<string, Omit<Site, "name">>;
export type SiteName = keyof typeof SITES;

const isSite = (name: string): name is SiteName => Object.hasOwn(SITES, name);

export function siteOf(name = "local"): Site {
  if (!isSite(name))
    throw new Error(
      `There is no site called "${name}". FOR_SITE can be ${Object.keys(SITES).join(", ")}.`,
    );
  return { name, ...SITES[name] };
}

// The places as a site may show them. One whose position it may not show has none here, so nothing that
// comes after can show it either.
export const placesOn = (name: SiteName, places: ListedPlace[]): ListedPlace[] =>
  withWebsites(SITES[name].unchecked ? places : withoutUnchecked(places), websites);
