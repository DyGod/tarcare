import { filesFor, shownOn } from "./shown.ts";
import { siteOf } from "./site.ts";
import { TOWN_LIST } from "./towns.ts";

// The site that this build or command is for. Nothing else in this folder reads the settings, or a file
// of listings, just because it is imported.
const site = siteOf(process.env.FOR_SITE);
// Tests build with one of Cloudflare's own keys.
export const siteKey = process.env.TURNSTILE_SITE_KEY ?? site.siteKey;
// Not in this repo, because they are many and tools/pictures/draw.ts makes them again. Without them,
// the pages show none.
export const PICTURES = process.env.PICTURES ?? "pictures";
// The tests use a made-up one.
export const TOWNS = process.env.TOWNS ?? TOWN_LIST;

export const shown = shownOn(site.name, filesFor(site, TOWNS));
export const { listings, hospitals, towns } = shown;
