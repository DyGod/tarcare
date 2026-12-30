import { expect, test } from "vitest";
import { filesFor, shownOn } from "../../src/data/shown.ts";
import { siteOf } from "../../src/data/site.ts";
import { inMemory, MIGRATIONS } from "./in-memory.ts";
import { fillWith } from "./seed.ts";

test("filling the database twice gives the same places, listings and hospitals, and keeps the totals", async () => {
  const { inside, database } = inMemory();
  inside.exec(`INSERT INTO searches VALUES ('2026-12-25', 'icare', 'Pasig, Metro Manila', 'near', 3);
    INSERT INTO taps VALUES ('2026-12-25', 'call', 'hospital', 2);
    INSERT INTO report_steps VALUES ('2026-12-25', 'opened', 4)`);
  const totals = () =>
    ["searches", "taps", "report_steps"].map((table) =>
      inside.prepare(`SELECT * FROM ${table}`).all(),
    );
  const before = totals();
  const count = (from: string) => inside.prepare(`SELECT count(*) AS n FROM ${from}`).get()?.n;
  const shown = shownOn("dev", filesFor(siteOf("local")));
  const fill = async () => {
    await fillWith(shown, database);
    return ["places", "listings", "spots", "spots WHERE spots MATCH 'kind : hospital'"].map(count);
  };
  const counts = [await fill(), await fill()];
  expect(counts[1]).toEqual(counts[0]);
  expect(totals()).toEqual(before);
  // Without its province, a total would mix two towns.
  const areas = inside.prepare("SELECT area FROM places WHERE town = 'San Jose'").all();
  expect(areas).toContainEqual({ area: "San Jose, Batangas" });
  expect(areas).toContainEqual({ area: "San Jose, Occidental Mindoro" });
  const [places, , spots, hospitals] = counts[0] ?? [];
  const onMap = count("spots WHERE spots MATCH 'kind : place'");
  expect(places).toBeGreaterThan(1_000);
  expect(hospitals).toBeGreaterThan(1_000);
  expect(spots).toBe(Number(onMap) + Number(hospitals));
});

test("the totals from before keep their numbers as not known, and the queries that sum them still work", () => {
  const last = MIGRATIONS.at(-1);
  expect(last?.name).toBe("0007_totals_more.sql");
  const { inside } = inMemory(MIGRATIONS.slice(0, -1));
  // Made up. `number` is how many.
  inside.exec(`INSERT INTO searches VALUES
    ('2026-12-24', 'icare', 'Pasig, Metro Manila', 3), ('2026-12-25', 'icare', 'Pasig, Metro Manila', 4),
    ('2026-12-25', 'none', 'none', 5);
    INSERT INTO taps VALUES ('2026-12-24', 'call', 2), ('2026-12-25', 'call', 6), ('2026-12-25', 'share', 1)`);
  // The same words as the queries in docs/plan.md, and as the admin has.
  const sums = [
    "SELECT hmo, town, sum(number) AS total FROM searches WHERE day > '2026-01-01' GROUP BY hmo, town ORDER BY hmo",
    "SELECT kind, sum(number) AS total FROM taps WHERE day > '2026-01-01' GROUP BY kind ORDER BY kind",
  ];
  const run = () => sums.map((query) => inside.prepare(query).all());
  const before30 = run();
  inside.exec(last?.sql ?? "");
  expect(run()).toEqual(before30);
  expect(inside.prepare("SELECT day, found, number FROM searches ORDER BY day, hmo").all()).toEqual(
    [
      { day: "2026-12-24", found: "unknown", number: 3 },
      { day: "2026-12-25", found: "unknown", number: 4 },
      { day: "2026-12-25", found: "unknown", number: 5 },
    ],
  );
  expect(inside.prepare("SELECT DISTINCT page FROM taps").all()).toEqual([{ page: "unknown" }]);
  // Counting goes on beside the old rows, and a new kind of row does not touch them.
  inside.exec(`INSERT INTO searches VALUES ('2026-12-25', 'icare', 'Pasig, Metro Manila', 'near', 1);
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
  const { inside } = inMemory();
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
      inside.exec(statement);
    }, statement).toThrow();
  const tables = inside
    .prepare(
      "SELECT name, sql FROM sqlite_schema WHERE name IN ('searches', 'taps', 'report_steps')",
    )
    .all();
  expect(tables).toHaveLength(3);
  for (const { sql } of tables) expect(String(sql)).toMatch(/STRICT, WITHOUT ROWID/);
});
