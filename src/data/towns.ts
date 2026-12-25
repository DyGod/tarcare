import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Hospital } from "../rules/hospital.ts";
import { isDay } from "../rules/listings.ts";
import { isObject } from "../rules/nearby.ts";
import { isTown, slugsOf } from "../rules/slugs.ts";
import {
  isSameTown,
  nearestOutside,
  spotOf,
  townOf,
  type Town,
  type TownName,
} from "../rules/town.ts";
import { hospitals } from "./hospitals.ts";
import { savedSpots } from "./spots.ts";

// The towns that got a page of their own.
export const TOWN_LIST = "data/town-pages.json";
// The tests use a made-up one.
export const TOWNS = process.env.TOWNS ?? TOWN_LIST;

export interface AddedTown extends TownName {
  // The day that it met the rule. See moreNeeded in src/rules/town.ts.
  added: string;
  seal: string;
}

// Shows that tools/towns/add.ts looked at the listings, which are not in this repo. A town keeps its page
// when it has fewer of them later, so nothing else can tell it from one that someone typed in. It is no
// secret: it stops a mistake, and not a person who wants to go around it.
const sealOf = ({ province, town, added }: Omit<AddedTown, "seal">) =>
  createHash("sha256")
    .update(JSON.stringify(["met the rule", province, town, added]))
    .digest("hex")
    .slice(0, 16);

export const sealed = ({ province, town }: TownName, added: string): AddedTown => ({
  ...{ province, town, added },
  seal: sealOf({ province, town, added }),
});

function isAdded(value: unknown): value is AddedTown {
  if (!isObject(value)) return false;
  const { province, town, added, seal } = value;
  return (
    typeof province === "string" &&
    typeof town === "string" &&
    isDay(added) &&
    seal === sealOf({ province, town, added })
  );
}

export function readTowns(file: unknown): AddedTown[] {
  if (!Array.isArray(file)) throw new Error("A file of town pages must be a list.");
  return file.map((one: unknown, i) => {
    if (!isAdded(one) || file.slice(0, i).some((other) => isSameTown(other as AddedTown, one)))
      throw new Error(
        `Only \`pnpm town\` may write the list of town pages. It did not write this line, or it is there twice: ${JSON.stringify(one)}`,
      );
    return one;
  });
}

const slugged = () => {
  const rows = savedSpots()
    .filter(isTown)
    .map((spot, id) => ({ ...spot, id }));
  const slugs = slugsOf(rows);
  return rows.map((row) => ({ ...row, slug: slugs.get(row.id) ?? "" }));
};
let spots: ReturnType<typeof slugged> | undefined;

// Stops when a town has no hospitals or no spot any more, so that its page never goes away unseen.
export function withPlaces(name: TownName, every: Hospital[] = hospitals): Town {
  const places = every.filter((place) => isSameTown(townOf(place), name));
  const spot = spotOf(name, (spots ??= slugged()));
  if (!places.length || !spot)
    throw new Error(
      `${name.town} in ${name.province} has ${places.length ? "no spot in data/spots.json" : "no places in data/places.json"}.`,
    );
  const { province, town } = name;
  const center = { lat: spot.lat, lon: spot.lon };
  const outside = nearestOutside(name, center, every);
  return { province, town, places, near: spot.slug, center, outside };
}

export const townsIn = (file: string): Town[] =>
  readTowns(JSON.parse(readFileSync(file, "utf8"))).map((town) => withPlaces(town));

export const towns = townsIn(TOWNS);
