import { execFileSync } from "node:child_process";
import { globSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";

const root = new URL("../../", import.meta.url).pathname;
const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true });
});

function build(siteKey: string) {
  const folder = mkdtempSync(join(tmpdir(), "site-"));
  made.push(folder);
  execFileSync("pnpm", ["exec", "astro", "build", "--outDir", folder], {
    cwd: root,
    env: { ...process.env, TURNSTILE_SITE_KEY: siteKey },
    stdio: "ignore",
  });
  const read = (file: string) => readFileSync(join(folder, file), "utf8");
  const naming = globSync("**/*", { cwd: folder, withFileTypes: true })
    .filter((one) => one.isFile())
    .map((one) => join(one.parentPath, one.name).slice(folder.length + 1))
    .filter((file) => read(file).includes("challenges.cloudflare.com"));
  return { read, naming: naming.sort() };
}

test("without a site key, nothing on the site names Turnstile", () => {
  const { read, naming } = build("");
  expect(naming).toEqual([]);
  expect(read("terms/index.html")).not.toContain("Turnstile");
}, 60_000);

test("with a site key, only the report page may load it", () => {
  // Cloudflare's published test key.
  const { read, naming } = build("1x00000000000000000000AA");
  expect(naming).toEqual(["_headers", "report/index.html"]);
  expect(read("report/index.html")).toContain(
    'data-sitekey="1x00000000000000000000AA" data-action="report"',
  );
  expect(read("terms/index.html")).toContain("Cloudflare Turnstile");
  const [everywhere = "", ...others] = read("_headers").split(/\n(?=\S)/);
  expect(everywhere).not.toContain("challenges.cloudflare.com");
  const report = others.find((rule) => rule.startsWith("/report/*\n  ! Content-Security-Policy\n"));
  const policyOf = (rule = "") => /^ {2}Content-Security-Policy: (.*)$/m.exec(rule)?.[1];
  const added = " https://challenges.cloudflare.com";
  expect(policyOf(report)).toBe(
    `${policyOf(everywhere)?.replace("script-src 'self'", `script-src 'self'${added}`) ?? ""}; frame-src${added}`,
  );
}, 60_000);
