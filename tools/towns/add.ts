// Gives towns a page of their own: checks the listings of tarcare.com, and writes the list.
// Usage: pnpm town "Quezon City" "San Jose, Batangas"
import { filesFor, shownOn } from "../../src/data/shown.ts";
import { siteOf } from "../../src/data/site.ts";
import { TOWN_LIST, townNamesIn } from "../../src/data/towns.ts";
import { pageOfTown } from "../../src/rules/town.ts";
import { isMadeUp } from "../built/data.ts";
import { addTowns, writeTowns } from "./choose.ts";

const names = process.argv.slice(2);
try {
  if (!names.length) throw new Error('Say which towns, as in: pnpm town "Quezon City"');
  // Never those of dev, which also has the lists of HMOs that did not agree, and never the sample.
  const { hospitals, listings } = shownOn("live", filesFor(siteOf("live")));
  if (isMadeUp(listings)) throw new Error("These are the made-up listings, which prove nothing.");
  const kept = townNamesIn(TOWN_LIST);
  const list = addTowns(names, kept, hospitals);
  writeTowns(TOWN_LIST, list);
  for (const town of list.slice(kept.length)) console.log(`Added ${pageOfTown(town)}`);
} catch (error) {
  console.error(`Nothing was added. ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
