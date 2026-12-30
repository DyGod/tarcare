// Makes the database of the site that FOR_SITE names, from the same files as its pages.
// Usage: pnpm db:local, pnpm db:dev or pnpm db:live
import { filesFor, shownOn } from "../../src/data/shown.ts";
import { siteOf } from "../../src/data/site.ts";
import { fillWith } from "./seed.ts";
import { databaseOf } from "./wrangler.ts";

const site = siteOf(process.env.FOR_SITE);
const shown = shownOn(site.name, filesFor(site));
const database = databaseOf(site.name);
database.migrate();
const { hasNewSpots, listings } = await fillWith(shown, database);
console.log(hasNewSpots ? "Place search is filled." : "Place search is up to date.");
console.log(
  `${listings} listings. Left out ${shown.listings.length - listings} for places that are not on the map.`,
);
