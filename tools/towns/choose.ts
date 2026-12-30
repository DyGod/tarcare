import { writeFileSync } from "node:fs";
import { sealed, withPlaces, type AddedTown } from "../../src/data/towns.ts";
import type { Hospital } from "../../src/rules/hospital.ts";
import { isSameTown, moreNeeded, townOf, type TownName } from "../../src/rules/town.ts";
import { slugOf } from "../../src/rules/words.ts";

const shown = ({ town, province }: TownName) => (town === province ? town : `${town}, ${province}`);

function find(name: string, every: Hospital[]): TownName {
  const all = new Map(every.map(townOf).map((town) => [shown(town), town]));
  const found = [...all].filter(([full, { town }]) =>
    [full, town].some((one) => slugOf(one) === slugOf(name)),
  );
  const [only, another] = found;
  if (!only)
    throw new Error(`There is no town "${name}". Write it as the page of its province does.`);
  if (another) throw new Error(`Say which one: ${found.map(([full]) => full).join("; ")}.`);
  return only[1];
}

// The list with these towns added, or an error when any of them may not be. A page is for good, so
// `every` must have only the listings that tarcare.com may show.
export function addTowns(names: string[], kept: AddedTown[], every: Hospital[]): AddedTown[] {
  const list = [...kept];
  for (const name of names) {
    const town = find(name, every);
    if (list.some((one) => isSameTown(one, town)))
      throw new Error(`${shown(town)} is already in the list.`);
    const more = moreNeeded(withPlaces(town, every).places);
    if (more)
      throw new Error(
        `${shown(town)} needs a listed HMO at ${more} more of its Level 1 to 3 hospitals. Only listings that tarcare.com may show count.`,
      );
    list.push(sealed(town));
  }
  return list;
}

export const writeTowns = (file: string, list: AddedTown[]) => {
  writeFileSync(file, `${JSON.stringify(list, null, 2)}\n`);
};
