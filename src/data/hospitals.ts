import { readFileSync } from "node:fs";
import { hospitalFrom } from "../rules/hospital.ts";
import { readListings } from "../rules/listings.ts";
import { everyPlace } from "./places.ts";

export const listingsIn = (file: string) => readListings(JSON.parse(readFileSync(file, "utf8")));

/** Private, so they are not in this repo. Without the setting, the made-up ones are used. */
export const listings = listingsIn(process.env.LISTINGS ?? "data/sample-listings.json");

/** Also those that are not on the map yet, because people look for them by name. */
export const hospitals = everyPlace().map((place) => hospitalFrom(place, listings));
