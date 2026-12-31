// Fills a folder with one made-up picture for every checked place but the first, so that any computer
// can test the pages without a map to draw from. It is as heavy as a picture may be, for the budget.
// Usage: node tools/pictures/made-up.ts <folder>
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pictureFor, sharedOf } from "../../src/data/pictures.ts";
import { hospitals } from "../../src/data/this-site.ts";

const [folder] = process.argv.slice(2);
if (!folder) throw new Error("Say which folder to fill.");
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
const [, ...files] = hospitals.flatMap((hospital) => pictureFor(hospital, hospitals) ?? []);
for (const file of files) {
  copyFileSync("tools/pictures/made-up.webp", join(folder, file));
  copyFileSync("tools/pictures/made-up.jpg", join(folder, sharedOf(file)));
}
