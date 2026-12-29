// Makes the database of the site that FOR_SITE names, from the same files as its pages.
// Usage: pnpm db:local, pnpm db:dev or pnpm db:live
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { listings } from "../../src/data/hospitals.ts";
import { placesOn, site } from "../../src/data/site.ts";
import { sql } from "./listed.ts";
import { seed } from "./seed.ts";
import { mapSpots } from "./spots.ts";

const wrangler = (words: string[], out: "inherit" | "pipe" = "inherit") =>
  execFileSync("node_modules/.bin/wrangler", ["d1", ...words, ...site.database], {
    encoding: "utf8",
    stdio: ["inherit", out, "inherit"],
  });
function run(file: string, text: string) {
  writeFileSync(file, text);
  wrangler(["execute", "DB", "--yes", "--file", file]);
}

// The spots from the map, unless the database already holds this version of them. Writing them uses a
// third of the free plan's daily row writes, and each deploy runs this.
function loadSpots() {
  const { version, fill } = mapSpots();
  const [answer] = JSON.parse(
    wrangler(
      ["execute", "DB", "--json", "--command", "SELECT version FROM loaded WHERE list = 'spots'"],
      "pipe",
    ),
  ) as { results: { version: string }[] }[];
  if (answer?.results[0]?.version === version) {
    console.log("Place search is up to date.");
    return;
  }
  // The version is written last, so a load that stops halfway is done again.
  run(
    ".cache/spots.sql",
    `DELETE FROM loaded WHERE list = 'spots';\n${fill}\nINSERT INTO loaded VALUES ('spots', ${sql(version)});\n`,
  );
  console.log("Place search is filled.");
}

const { fill, shown } = seed(placesOn(site.name), listings);
mkdirSync(".cache", { recursive: true });
wrangler(["migrations", "apply", "DB"]);
loadSpots();
// After the spots, because loading those takes the hospitals out.
run(".cache/places.sql", fill);
console.log(
  `${shown} listings. Left out ${listings.length - shown} for places that are not on the map.`,
);
