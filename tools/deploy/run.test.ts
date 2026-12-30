import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";

// A stand-in for pnpm, which says what it was asked. It is all there is in PATH, so nothing here can
// deploy.
const folder = mkdtempSync(join(tmpdir(), "deploy-"));
writeFileSync(
  join(folder, "pnpm"),
  `#!/bin/sh
echo "ran $* for \${FOR_SITE-no site}"
case " $* " in *" $BAD "*) kill -9 $$ ;; esac
`,
  { mode: 0o755 },
);
afterAll(() => {
  rmSync(folder, { recursive: true });
});

function run(words: string[], bad = "none") {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ["tools/deploy/run.ts", ...words],
    { env: { PATH: folder, BAD: bad }, encoding: "utf8" },
  );
  return { status, stderr, ran: stdout.split("\n").filter((line) => line.startsWith("ran ")) };
}

test("each step gets its settings, and only that step", () => {
  const { status, ran } = run(["live"]);
  expect(status).toBe(0);
  expect(ran).toContain("ran build:real for live");
  expect(ran.at(-2)).toBe("ran exec wrangler deploy --env= for no site");
});

test("a step that is stopped also stops the deploy", () => {
  const { status, stderr, ran } = run(["live"], "db:live");
  expect(status).toBe(1);
  expect(stderr).toContain("Stopped at `pnpm db:live`");
  expect(ran.at(-1)).toContain("db:live");
});

// Someone who adds --dry-run does not want a deploy.
test.each(["", "local", "live --dry-run", "dev -- --dry-run"])("nothing runs for `%s`", (words) => {
  const { status, stderr, ran } = run(words.split(" "));
  expect(status).toBe(1);
  expect(stderr).toContain("dev or live");
  expect(ran).toEqual([]);
});
