/// <reference types="node" />
import { globSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const migrations = `${import.meta.dirname}/../migrations`;

// A real database made by our migrations, for the tests.
export function migrated(): DatabaseSync {
  const database = new DatabaseSync(":memory:");
  for (const name of globSync("*.sql", { cwd: migrations }).sort())
    database.exec(readFileSync(`${migrations}/${name}`, "utf8"));
  return database;
}

// The part of D1 that the API uses. What is wrong comes as a rejected promise, as from D1.
export function asD1(database: DatabaseSync): D1Database {
  const statement = (text: string, values: SQLInputValue[] = []) => ({
    bind: (...bound: SQLInputValue[]) => statement(text, bound),
    run: () =>
      Promise.try(() => ({
        meta: { changes: Number(database.prepare(text).run(...values).changes) },
      })),
    all: () => Promise.try(() => ({ results: database.prepare(text).all(...values) })),
    first: (column: string) =>
      Promise.try(() => database.prepare(text).get(...values)?.[column] ?? null),
  });
  const d1: unknown = {
    prepare: (text: string) => statement(text),
    batch: (all: ReturnType<typeof statement>[]) => Promise.all(all.map((one) => one.all())),
  };
  return d1 as D1Database;
}

export const allow = { limit: () => Promise.resolve({ success: true }) };
export const refuse = { limit: () => Promise.resolve({ success: false }) };
