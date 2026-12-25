import { spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { mapSpots } from "./spots.ts";

const root = `${import.meta.dirname}/../..`;

test("filling the database twice gives the same places, listings and hospitals, and keeps the totals", () => {
  const database = new DatabaseSync(":memory:");
  for (const name of globSync("*.sql", { cwd: `${root}/migrations` }).sort())
    database.exec(readFileSync(`${root}/migrations/${name}`, "utf8"));
  database.exec(`INSERT INTO searches VALUES ('2026-12-25', 'icare', 'Pasig, Metro Manila', 3);
    INSERT INTO taps VALUES ('2026-12-25', 'call', 2)`);
  const totals = () =>
    ["searches", "taps"].map((table) => database.prepare(`SELECT * FROM ${table}`).all());
  const before = totals();
  database.exec(mapSpots().fill);
  const count = (from: string) => database.prepare(`SELECT count(*) AS n FROM ${from}`).get()?.n;
  const onMap = count("spots");
  const { stdout } = spawnSync(
    process.execPath,
    [`${root}/tools/database/seed.ts`, "--unchecked", `${root}/data/sample-listings.json`],
    { encoding: "utf8", maxBuffer: 1e8 },
  );
  const counts = [1, 2].map(() => {
    database.exec(stdout);
    return ["places", "listings", "spots", "spots WHERE spots MATCH 'kind : hospital'"].map(count);
  });
  expect(counts[1]).toEqual(counts[0]);
  expect(totals()).toEqual(before);
  // Without its province, a total would mix two towns.
  const areas = database.prepare("SELECT area FROM places WHERE town = 'San Jose'").all();
  expect(areas).toContainEqual({ area: "San Jose, Batangas" });
  expect(areas).toContainEqual({ area: "San Jose, Occidental Mindoro" });
  const [places, , spots, hospitals] = counts[0] ?? [];
  expect(places).toBeGreaterThan(1_000);
  expect(hospitals).toBeGreaterThan(1_000);
  expect(spots).toBe(Number(onMap) + Number(hospitals));
});
