import { globSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { listings } from "../../src/data/hospitals.ts";
import { placesOn } from "../../src/data/site.ts";
import { seed } from "./seed.ts";
import { mapSpots } from "./spots.ts";

const root = `${import.meta.dirname}/../..`;
const migrationsOf = () => globSync("*.sql", { cwd: `${root}/migrations` }).sort();

test("filling the database twice gives the same places, listings and hospitals, and keeps the totals", () => {
  const database = new DatabaseSync(":memory:");
  for (const name of migrationsOf())
    database.exec(readFileSync(`${root}/migrations/${name}`, "utf8"));
  database.exec(`INSERT INTO searches VALUES ('2026-12-25', 'icare', 'Pasig, Metro Manila', 'near', 3);
    INSERT INTO taps VALUES ('2026-12-25', 'call', 'hospital', 2);
    INSERT INTO report_steps VALUES ('2026-12-25', 'opened', 4)`);
  const totals = () =>
    ["searches", "taps", "report_steps"].map((table) =>
      database.prepare(`SELECT * FROM ${table}`).all(),
    );
  const before = totals();
  database.exec(mapSpots().fill);
  const count = (from: string) => database.prepare(`SELECT count(*) AS n FROM ${from}`).get()?.n;
  const onMap = count("spots");
  const { fill } = seed(placesOn("dev"), listings);
  const counts = [1, 2].map(() => {
    database.exec(fill);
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

test("the totals from before keep their numbers as not known, and the queries that sum them still work", () => {
  const database = new DatabaseSync(":memory:");
  const [last = "", ...before] = migrationsOf().reverse();
  expect(last).toBe("0007_totals_more.sql");
  for (const name of before.reverse())
    database.exec(readFileSync(`${root}/migrations/${name}`, "utf8"));
  // Made up. `number` is how many.
  database.exec(`INSERT INTO searches VALUES
    ('2026-12-24', 'icare', 'Pasig, Metro Manila', 3), ('2026-12-25', 'icare', 'Pasig, Metro Manila', 4),
    ('2026-12-25', 'none', 'none', 5);
    INSERT INTO taps VALUES ('2026-12-24', 'call', 2), ('2026-12-25', 'call', 6), ('2026-12-25', 'share', 1)`);
  // The same words as the queries in docs/plan.md, and as the admin has.
  const sums = [
    "SELECT hmo, town, sum(number) AS total FROM searches WHERE day > '2026-01-01' GROUP BY hmo, town ORDER BY hmo",
    "SELECT kind, sum(number) AS total FROM taps WHERE day > '2026-01-01' GROUP BY kind ORDER BY kind",
  ];
  const run = () => sums.map((query) => database.prepare(query).all());
  const before30 = run();
  database.exec(readFileSync(`${root}/migrations/${last}`, "utf8"));
  expect(run()).toEqual(before30);
  expect(
    database.prepare("SELECT day, found, number FROM searches ORDER BY day, hmo").all(),
  ).toEqual([
    { day: "2026-12-24", found: "unknown", number: 3 },
    { day: "2026-12-25", found: "unknown", number: 4 },
    { day: "2026-12-25", found: "unknown", number: 5 },
  ]);
  expect(database.prepare("SELECT DISTINCT page FROM taps").all()).toEqual([{ page: "unknown" }]);
  // Counting goes on beside the old rows, and a new kind of row does not touch them.
  database.exec(`INSERT INTO searches VALUES ('2026-12-25', 'icare', 'Pasig, Metro Manila', 'near', 1);
    INSERT INTO taps VALUES ('2026-12-25', 'call', 'er', 1)`);
  expect(run()).toEqual([
    [
      { hmo: "icare", town: "Pasig, Metro Manila", total: 8 },
      { hmo: "none", town: "none", total: 5 },
    ],
    [
      { kind: "call", total: 9 },
      { kind: "share", total: 1 },
    ],
  ]);
});

test("the new tables take only the words that we count, and are kept without a rowid", () => {
  const database = new DatabaseSync(":memory:");
  for (const name of migrationsOf())
    database.exec(readFileSync(`${root}/migrations/${name}`, "utf8"));
  const refused = [
    "INSERT INTO searches VALUES ('2026-12-25', 'icare', 'none', 'nearby', 1)",
    "INSERT INTO searches VALUES ('today', 'icare', 'none', 'near', 1)",
    "INSERT INTO taps VALUES ('2026-12-25', 'call', '/hospitals/659/', 1)",
    "INSERT INTO taps VALUES ('2026-12-25', 'report', 'home', 1)",
    "INSERT INTO report_steps VALUES ('2026-12-25', 'started', 1)",
    "INSERT INTO report_steps VALUES ('2026-12-25', 'opened', 'many')",
  ];
  for (const statement of refused)
    expect(() => {
      database.exec(statement);
    }, statement).toThrow();
  const tables = database
    .prepare(
      "SELECT name, sql FROM sqlite_schema WHERE name IN ('searches', 'taps', 'report_steps')",
    )
    .all();
  expect(tables).toHaveLength(3);
  for (const { sql } of tables) expect(String(sql)).toMatch(/STRICT, WITHOUT ROWID/);
});
