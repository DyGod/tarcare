// Fills the table that place search reads with the spots from the map, unless the database already
// holds this version of them. Writing it uses a third of the free plan's daily row writes, and
// `pnpm deploy:dev` runs each time. Run seed.ts after it, which adds the hospitals.
// Usage: node tools/database/load-spots.ts <--local, or --remote and --env>
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { sql } from "./listed.ts";
import { mapSpots } from "./spots.ts";

const target = process.argv.slice(2);
const execute = (...how: string[]) =>
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", ...target, ...how], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });

const { version, fill } = mapSpots();
const [answer] = JSON.parse(
  execute("--json", "--command", "SELECT version FROM loaded WHERE list = 'spots'"),
) as { results: { version: string }[] }[];

if (answer?.results[0]?.version === version) console.log("Place search is up to date.");
else {
  const file = ".cache/spots.sql";
  // The version is written last, so a load that stops halfway is done again.
  writeFileSync(
    file,
    `DELETE FROM loaded WHERE list = 'spots';\n${fill}\nINSERT INTO loaded VALUES ('spots', ${sql(version)});\n`,
  );
  execute("--yes", "--file", file);
  console.log("Place search is filled.");
}
