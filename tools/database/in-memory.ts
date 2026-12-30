import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Database, Row } from "./wrangler.ts";

const folder = join(import.meta.dirname, "../../migrations");
// In order.
export const MIGRATIONS = globSync("*.sql", { cwd: folder })
  .sort()
  .map((name) => ({ name, sql: readFileSync(join(folder, name), "utf8") }));

// A real database for the tests, made by our migrations. `inside` is for looking at it directly.
export function inMemory(migrations = MIGRATIONS): { inside: DatabaseSync; database: Database } {
  const inside = new DatabaseSync(":memory:");
  for (const { sql } of migrations) inside.exec(sql);
  return {
    inside,
    database: {
      read: (...statements) =>
        Promise.try(() => statements.map((one) => inside.prepare(one).all() as Row[])),
      write: (statements) =>
        Promise.try(() => {
          inside.exec("BEGIN");
          try {
            inside.exec(statements);
            inside.exec("COMMIT");
          } catch (error) {
            inside.exec("ROLLBACK");
            throw error;
          }
        }),
    },
  };
}
