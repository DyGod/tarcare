import type { ListedPlace } from "./listed.ts";
import { readableName } from "./names.ts";
import { writtenWords } from "./words.ts";

/** Its page, by its name in the address: "/hospitals/metro-manila/". */
export const slugOf = (province: string) => writtenWords(province).join("-").toLowerCase();

/** What a place is listed under: its province, a city that is in no province, or Metro Manila. */
export function provinceOf({ province, region }: Pick<ListedPlace, "province" | "region">): string {
  return region.startsWith("NATIONAL") && province !== "PROVINCE OF RIZAL"
    ? "Metro Manila"
    : readableName(province.replace(/^PROVINCE OF |(?<!^MOUNTAIN) PROVINCE$/, ""));
}

/** "Pasig City, Metro Manila" */
export function areaOf(place: Pick<ListedPlace, "town" | "province" | "region">): string {
  const wider = provinceOf(place);
  // An independent city is listed as its own province.
  return [readableName(place.town), ...(wider.endsWith("City") ? [] : [wider])].join(", ");
}

/** The province around each city that is in none. People look for its hospitals there too. */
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

/** The three parts of the country that we list, in the words of the first page. */
export const PARTS = ["Luzon", "Cebu", "Davao Region"] as const;
export const partOf = ({ region }: Pick<ListedPlace, "region">): (typeof PARTS)[number] =>
  region === "REGION VII" ? "Cebu" : region === "REGION XI" ? "Davao Region" : "Luzon";
