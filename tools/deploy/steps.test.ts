import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { deploy, lineOf, stepsOf, type Deployed } from "./steps.ts";

const SITES: Deployed[] = ["live", "dev"];

// What runs when the steps that have one of these words go wrong.
function ran(site: Deployed, ...bad: string[]) {
  const lines: string[] = [];
  let problem = "";
  try {
    deploy(site, (step) => {
      lines.push(lineOf(step));
      return !step.words.some((word) => bad.includes(word));
    });
  } catch (error) {
    problem = (error as Error).message;
  }
  return { lines, problem };
}
const at = (lines: string[], words: string) => {
  const index = lines.findIndex((line) => line.includes(words));
  expect(index, words).toBeGreaterThanOrEqual(0);
  return index;
};

test.each(SITES)("%s gets its own data, in an order that never leaves it broken", (site) => {
  const { lines, problem } = ran(site);
  expect(problem).toBe("");
  const order = ["check", "pictures", "listings", "build:real", `db:${site}`, "wrangler deploy"];
  const places = order.map((words) => at(lines, words));
  expect(places).toEqual(places.toSorted((a, b) => a - b));
  const other = site === "live" ? "dev" : "live";
  expect(lines.join("\n")).not.toMatch(new RegExp(`:${other}|=${other}`));
});

test("each site is built and sent under its own name", () => {
  const of = (site: Deployed) => stepsOf(site).find(({ words }) => words.includes("build:real"));
  expect(SITES.map((site) => of(site)?.env)).toEqual([{ FOR_SITE: "live" }, { FOR_SITE: "dev" }]);
  expect(ran("live").lines).toContain("pnpm exec wrangler deploy --env=");
  expect(ran("dev").lines).toContain("pnpm exec wrangler deploy --env=dev");
  // Those of dev also have the lists that may not be on tarcare.com.
  expect(ran("live").lines).toContain("pnpm --dir admin listings:live");
});

test.each(SITES)("nothing of %s runs after a step that went wrong", (site) => {
  for (const { words, mayFail } of stepsOf(site)) {
    if (mayFail) continue;
    const last = words.at(-1) ?? "";
    const { lines, problem } = ran(site, last);
    expect(lines.at(-1)).toContain(last);
    expect(problem).toContain(`Stopped at \`pnpm ${words.join(" ")}\``);
  }
});

test("search engines hear only of tarcare.com, and a deploy goes on without them", () => {
  const { lines, problem } = ran("live", "before", "send");
  expect(problem).toBe("");
  expect(at(lines, "indexnow before")).toBeLessThan(at(lines, "db:live"));
  expect(at(lines, "indexnow send")).toBe(lines.length - 1);
  expect(ran("dev").lines.join()).not.toContain("indexnow");
});

test("every step is a command that there is", () => {
  const scriptsIn = (file: string) =>
    Object.keys((JSON.parse(readFileSync(file, "utf8")) as { scripts: object }).scripts);
  const ours = scriptsIn("package.json");
  for (const site of SITES)
    for (const { words } of stepsOf(site)) {
      const [first = ""] = words;
      // Those of the admin are in the private repo.
      if (!["exec", "--dir"].includes(first)) expect(ours).toContain(first);
    }
});
