// Writes a list of town pages for the tests, chosen with the made-up listings.
// Usage: node tools/towns/made-up.ts <file>
import { hospitals } from "../../src/data/hospitals.ts";
import { sealed } from "../../src/data/towns.ts";
import { addTowns, writeTowns } from "./choose.ts";

const [file] = process.argv.slice(2);
if (!file) throw new Error("Say which file to write.");
const DAY = "2026-12-25";
// As one whose listings went after it was added.
const later = sealed({ province: "Metro Manila", town: "Pateros" }, DAY);
writeTowns(
  file,
  addTowns(["Quezon City", "Manila", "Davao City", "Pasig City"], [later], hospitals, DAY),
);
