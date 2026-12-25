import { existsSync, readFileSync } from "node:fs";
import { hospitalFrom } from "../rules/hospital.ts";
import { readListings } from "../rules/listings.ts";
import { placesOn, site } from "./site.ts";

export function listingsIn(file: string) {
  if (!existsSync(file))
    throw new Error(
      `There is no file of listings at "${file}". The real ones are private: \`pnpm listings\` in admin/ makes those of dev, and \`pnpm listings:live\` those of tarcare.com.`,
    );
  return readListings(JSON.parse(readFileSync(file, "utf8")));
}

export const listings = listingsIn(site.listings);

// Also those that are not on the map yet, because people look for them by name.
export const hospitals = placesOn(site.name).map((place) => hospitalFrom(place, listings));
