import { readFileSync } from "node:fs";
import { hospitalFrom } from "../rules/hospital.ts";
import { readListings } from "../rules/listings.ts";
import { everyPlace } from "./places.ts";

/** Private, so they are not in this repo. Without the setting, the made-up ones are used. */
const file = process.env.LISTINGS ?? "data/sample-listings.json";

export const listings = readListings(JSON.parse(readFileSync(file, "utf8")));

/** Also those that are not on the map yet, because people look for them by name. */
export const hospitals = everyPlace().map((place) => hospitalFrom(place, listings));
