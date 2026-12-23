import { distanceKm, type Point } from "../../src/rules/distance.ts";
import { telling } from "./match.ts";

export interface Named extends Point {
  names: string[];
}

const EXTRA = new Set(["PROVINCE", "MUNICIPALITY"]);

function fullKey(name: string): string {
  const all = telling(name.replace(/\(.*?\)/g, " ")).filter((word) => !EXTRA.has(word));
  const plain = all.filter((word) => word !== "CITY");
  return (plain.length < all.length ? [...plain, "CITY"] : plain).join(" ");
}
const shortKey = (name: string) => fullKey(name).replace(/ CITY$/, "");

function index(list: Named[], key: (name: string) => string): Map<string, Point[]> {
  const found = new Map<string, Point[]>();
  for (const { names, lat, lon } of list)
    for (const name of new Set(names.map(key)))
      found.set(name, [...(found.get(name) ?? []), { lat, lon }]);
  return found;
}

const SAME_TOWN_KM = 60;

/**
 * Finds a town's position from the names PhilHealth lists it under. List each town's own point
 * before its boundary: the middle of a wide boundary can be far from where people live.
 */
export function townFinder({ provinces, towns }: { provinces: Named[]; towns: Named[] }) {
  const byFullName = index(towns, fullKey);
  const byShortName = index(towns, shortKey);
  const byProvince = index(provinces, fullKey);
  // "Quezon City" must be tried whole first: "Quezon" alone is a town in another province.
  const named = (name: string) => byFullName.get(fullKey(name)) ?? byShortName.get(shortKey(name));

  return (town: string, province: string): Point | null => {
    const heading = byProvince.get(fullKey(province))?.[0] ?? named(province)?.[0];
    const found = named(town);
    if (!found) return named(province)?.[0] ?? null;
    if (!heading) return found[0] ?? null;
    const [nearest] = found.toSorted((a, b) => distanceKm(heading, a) - distanceKm(heading, b));
    if (!nearest) return null;
    return found.find((point) => distanceKm(point, nearest) <= SAME_TOWN_KM) ?? null;
  };
}
