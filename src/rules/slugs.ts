import { isSlug, numberIn } from "./address.ts";
import { TIER, type Tier } from "./spots.ts";
import { slugOf } from "./words.ts";

interface Called {
  id: number;
  name: string;
  area: string;
  tier: Tier;
}

export const isTown = ({ tier }: Pick<Called, "tier">) => tier <= TIER.town;

// From the shortest slug that says enough to the one that says all we know. Only a city or a town goes by
// its name alone, and then without "City", as people say it.
function waysToCall({ name, area, tier }: Called): string[] {
  const own = slugOf(name);
  const [town = "", ...wider] = area.split(", ").map(slugOf);
  const alone = isTown({ tier }) ? [own.replace(/-city$/, ""), own] : [];
  return [...new Set([...alone, `${own},${town}`, [own, town, ...wider].join(",")])];
}

// The rows whose name says too little. A barangay that is called like a city does not count for the city.
export function sharedNames(rows: Called[]): Set<number> {
  const twice = (some: Called[]) =>
    [...Map.groupBy(some, ({ name }) => slugOf(name)).values()].filter(({ length }) => length > 1);
  return new Set(
    [
      ...twice(rows.filter(isTown)).flat(),
      ...twice(rows)
        .flat()
        .filter((row) => !isTown(row)),
    ].map(({ id }) => id),
  );
}

// The slug of each spot by its row. When two could have the same one, neither gets it: a link that was
// typed with it then asks which one is meant.
export function slugsOf(rows: Called[]): Map<number, string> {
  const slugs = new Map<number, string>();
  // A barangay never makes the slug of a city longer.
  for (const some of [rows.filter(isTown), rows.filter((row) => !isTown(row))]) {
    const taken = new Set(slugs.values());
    const all = some.map((row) => ({ id: row.id, ways: waysToCall(row) }));
    const same = Map.groupBy(
      all.flatMap(({ ways }) => ways),
      (slug) => slug,
    );
    // Digits alone are the number of a hospital, and "here" is the person.
    const isFree = (slug: string) =>
      same.get(slug)?.length === 1 && !taken.has(slug) && isSlug(slug) && numberIn(slug) === null;
    // The map can have the same name twice in one town, as "Banga I" and "Banga Ⅰ".
    const twins = new Map<string, number>();
    for (const { id, ways } of all) {
      const free = ways.find(isFree);
      const longest = ways.at(-1) ?? "";
      const count = (twins.get(longest) ?? 0) + 1;
      if (!free) twins.set(longest, count);
      slugs.set(id, free ?? `${longest},${count}`);
    }
  }
  return slugs;
}
