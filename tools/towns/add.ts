// Gives towns a page of their own: checks the listings that LISTINGS names, and writes the list.
// Usage: pnpm town "Quezon City" "San Jose, Batangas"
import { readFileSync } from "node:fs";
import { hospitals, listings } from "../../src/data/hospitals.ts";
import { readTowns, TOWN_LIST } from "../../src/data/towns.ts";
import { manilaDay } from "../../src/rules/listings.ts";
import { pageOfTown } from "../../src/rules/town.ts";
import { isMadeUp } from "../built/data.ts";
import { addTowns, writeTowns } from "./choose.ts";

const names = process.argv.slice(2);
try {
  if (!names.length) throw new Error('Say which towns, as in: pnpm town "Quezon City"');
  if (isMadeUp(listings))
    throw new Error("LISTINGS names the made-up listings, which prove nothing.");
  const kept = readTowns(JSON.parse(readFileSync(TOWN_LIST, "utf8")));
  const list = addTowns(names, kept, hospitals, manilaDay(new Date()));
  writeTowns(TOWN_LIST, list);
  for (const town of list.slice(kept.length)) console.log(`Added ${pageOfTown(town)}`);
} catch (error) {
  console.error(`Nothing was added. ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
