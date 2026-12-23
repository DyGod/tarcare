import { spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test, vi } from "vitest";
import { sql } from "../database/listed.ts";
import { markOf } from "../database/tables.ts";
import { builtFrom, tables, whyNot } from "./data.ts";

const root = new URL("../../", import.meta.url).pathname;

test("the made-up listings are refused before anyone looks at a database", () => {
  const look = vi.fn(() => "same");
  expect(whyNot({ sample: true, mark: "same" }, look)).toContain("made-up");
  expect(look).not.toHaveBeenCalled();
});

test("only the database with the same data will do", () => {
  expect(whyNot({ sample: false, mark: "same" }, () => "same")).toBeNull();
  expect(whyNot({ sample: false, mark: "same" }, () => "other")).toContain("the same data");
});

test("a database that was filled from the same files has the same mark, until a row changes", () => {
  const database = new DatabaseSync(":memory:");
  for (const name of globSync("*.sql", { cwd: `${root}migrations` }).sort())
    database.exec(readFileSync(`${root}migrations/${name}`, "utf8"));
  for (const { name, columns, rows } of tables)
    for (const row of rows)
      database.exec(
        `INSERT INTO ${name} (${columns.join(", ")}) VALUES (${row.map(sql).join(", ")})`,
      );
  const read = () =>
    markOf(
      tables.map(({ name, columns }) =>
        database
          .prepare(`SELECT ${columns.join(", ")} FROM ${name} ORDER BY random()`)
          .all()
          .map((row) => Object.values(row) as (string | number | null)[]),
      ),
    );
  expect(read()).toBe(builtFrom().mark);
  database.exec("UPDATE places SET phone_show = NULL, phone_dial = NULL WHERE id = 1");
  expect(read()).not.toBe(builtFrom().mark);
});

// With real pages it would go on to read the database.
test.skipIf(!builtFrom().sample)(
  "wrangler refuses to deploy the sample to dev or live",
  () => {
    for (const site of [["--env", "dev"], []]) {
      const { status, stdout, stderr } = spawnSync(
        `${root}node_modules/.bin/wrangler`,
        ["deploy", "--dry-run", ...site],
        { cwd: root, encoding: "utf8" },
      );
      expect(status).toBe(1);
      expect(stdout + stderr).toContain("Not deployed. These pages have the made-up listings.");
    }
  },
  30_000,
);
