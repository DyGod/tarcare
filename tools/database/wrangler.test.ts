import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { databaseOf } from "./wrangler.ts";

const root = mkdtempSync(join(tmpdir(), "wrangler-"));
afterAll(() => {
  rmSync(root, { recursive: true });
});

// A stand-in that keeps what it was asked, and the setting for logs, and then does this.
function standIn(script: string) {
  mkdirSync(join(root, "node_modules/.bin"), { recursive: true });
  writeFileSync(
    join(root, "node_modules/.bin/wrangler"),
    `#!/bin/sh\nprintf '%s\\n' "logs $WRANGLER_WRITE_LOGS" "$@" > asked\n${script}\n`,
    { mode: 0o755 },
  );
}
const asked = () => readFileSync(join(root, "asked"), "utf8").split("\n").slice(0, -1);

// What wrangler 4.176 printed for a remote `--file --json`, against a stand-in for D1.
const PROGRESS = `├ Checking if file needs uploading
│
├ 🌀 Uploading 468527c8-4f0e-4536-abe2-dd2da5a441b5.0123456789abcdef.sql
│ 🌀 Uploading complete.
│`;
const printed = (answer: string) => {
  standIn(`cat <<'END'\n${PROGRESS}\n${answer}\nEND`);
};

test("reads the answer after wrangler's lines about how far it is", async () => {
  printed('[\n  { "results": [{ "n": 1 }], "success": true },\n  { "results": [] }\n]');
  expect(await databaseOf("dev", { root }).read("SELECT 1", "SELECT 2")).toEqual([[{ n: 1 }], []]);
  expect(asked().at(-1)).toBe("SELECT 1; SELECT 2");
  printed("");
  await expect(databaseOf("dev", { root }).read("SELECT 1")).rejects.toThrow("no answer");
});

test.each([
  // Without the empty name, wrangler asks which one, or takes that of CLOUDFLARE_ENV.
  ["live", ["--remote", "--env", ""]],
  ["dev", ["--remote", "--env", "dev"]],
  ["local", ["--local"]],
] as const)("asks the database of %s, and keeps nothing it says in a log", async (name, flags) => {
  printed('[{ "results": [] }]');
  await databaseOf(name, { root }).read("SELECT 1");
  expect(asked()).toEqual([
    ...["logs false", "d1", "execute", "DB", ...flags],
    ...["--yes", "--json", "--command", "SELECT 1"],
  ]);
  databaseOf(name, { root }).migrate();
  expect(asked().slice(1)).toEqual(["d1", "migrations", "apply", "DB", ...flags]);
});

test("sends all statements in one file, and leaves no copy of it", async () => {
  standIn(`for last; do :; done; cp "$last" sent; echo '[{ "results": [] }]'`);
  await databaseOf("dev", { root }).write("DELETE FROM a;\nDELETE FROM b;");
  expect(readFileSync(join(root, "sent"), "utf8")).toBe("DELETE FROM a;\nDELETE FROM b;");
  expect(existsSync(asked().at(-1) ?? "")).toBe(false);
});

test("a failure says what wrangler said", async () => {
  standIn("echo 'no such table: spots'; echo 'Not signed in.' >&2; exit 1");
  const database = databaseOf("dev", { root });
  const said = /^Wrangler said: no such table: spots\nNot signed in\.$/;
  await expect(database.read("SELECT 1")).rejects.toThrow(said);
  await expect(database.write("DELETE FROM a;")).rejects.toThrow(said);
});

test("waits no longer than it was told", async () => {
  standIn("exec sleep 30");
  await expect(databaseOf("dev", { root, timeout: 200 }).read("SELECT 1")).rejects.toThrow(
    "Wrangler said",
  );
});
