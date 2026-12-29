// Gives towns a page of their own: checks the listings of tarcare.com, and writes the list.
// Usage: pnpm town "Quezon City" "San Jose, Batangas"
import { readFileSync } from "node:fs";
import { hospitals, listings } from "../../src/data/hospitals.ts";
import { site } from "../../src/data/site.ts";
import { readTowns, TOWN_LIST } from "../../src/data/towns.ts";
import { pageOfTown } from "../../src/rules/town.ts";
import { isMadeUp } from "../built/data.ts";
import { addTowns, onlyLive, writeTowns } from "./choose.ts";

const names = process.argv.slice(2);
try {
  onlyLive(site.name);
  if (!names.length) throw new Error('Say which towns, as in: pnpm town "Quezon City"');
  if (isMadeUp(listings)) throw new Error("These are the made-up listings, which prove nothing.");
  const kept = readTowns(JSON.parse(readFileSync(TOWN_LIST, "utf8")));
  const list = addTowns(names, kept, hospitals);
  writeTowns(TOWN_LIST, list);
  for (const town of list.slice(kept.length)) console.log(`Added ${pageOfTown(town)}`);
} catch (error) {
  console.error(`Nothing was added. ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
