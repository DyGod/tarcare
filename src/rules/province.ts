import type { ListedPlace } from "./listed.ts";
import { readableName } from "./names.ts";
import { slugOf } from "./words.ts";

// What a place is listed under: its province, a city that is in no province, or Metro Manila.
export function provinceOf({ province, region }: Pick<ListedPlace, "province" | "region">): string {
  return region.startsWith("NATIONAL") && province !== "PROVINCE OF RIZAL"
    ? "Metro Manila"
    : readableName(province.replace(/^PROVINCE OF |(?<!^MOUNTAIN) PROVINCE$/, ""));
}

// An independent city is listed as its own province.
export const isOwnProvince = (province: string) => province.endsWith("City");

export const pageOfProvince = (province: string) => `/hospitals/${slugOf(province)}/`;

export function areaOf(place: Pick<ListedPlace, "town" | "province" | "region">): string {
  const wider = provinceOf(place);
  return [readableName(place.town), ...(isOwnProvince(wider) ? [] : [wider])].join(", ");
}

// The province around each city that is in none. People look for its hospitals there too.
export const AROUND: Record<string, string> = {
  "Angeles City": "Pampanga",
  "Baguio City": "Benguet",
  "Cebu City": "Cebu",
  "Dagupan City": "Pangasinan",
  "Davao City": "Davao del Sur",
  "Lapu-Lapu City": "Cebu",
  "Lucena City": "Quezon",
  "Mandaue City": "Cebu",
  "Naga City": "Camarines Sur",
  "Olongapo City": "Zambales",
  "Puerto Princesa City": "Palawan",
  "Santiago City": "Isabela",
};

// Those have pages of their own, but someone may look for them on this one.
export const besideOf = (province: string): string[] =>
  AROUND[province]
    ? [AROUND[province]]
    : Object.keys(AROUND).filter((city) => AROUND[city] === province);

// The three parts of the country that we list, in the words of the first page.
export const PARTS = ["Luzon", "Cebu", "Davao Region"] as const;
export const partOf = ({ region }: Pick<ListedPlace, "region">): (typeof PARTS)[number] =>
  region === "REGION VII" ? "Cebu" : region === "REGION XI" ? "Davao Region" : "Luzon";
