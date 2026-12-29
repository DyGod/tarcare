import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Marks } from "./marks.ts";
import { KEY, LIVE, preview, remember, send, type Where } from "./tell.ts";

// tarcare.com and IndexNow in one, on this computer. No test may ask the real ones.
let shown: Marks | null;
let answers: { marks: number; indexNow: number };
let sent: { type: string | undefined; body: unknown }[];
let asked: number;
let slowMs: number;
const server = createServer((request, answer) => {
  if (request.method === "POST") {
    let body = "";
    request.on("data", (part: Buffer) => (body += part.toString()));
    request.on("end", () => {
      sent.push({ type: request.headers["content-type"], body: JSON.parse(body) });
      answer.writeHead(answers.indexNow).end();
    });
    return;
  }
  asked++;
  const isThere = request.url === "/page-marks.json" && shown;
  setTimeout(() => {
    answer.writeHead(isThere ? answers.marks : 404).end(isThere ? JSON.stringify(shown) : "");
  }, slowMs);
});

let where: Where;
beforeEach(async () => {
  shown = { "/": "a", "/about/": "b" };
  answers = { marks: 200, indexNow: 200 };
  sent = [];
  asked = 0;
  slowMs = 0;
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const folder = mkdtempSync(join(tmpdir(), "indexnow-"));
  where = {
    served: url,
    indexNow: `${url}/indexnow`,
    dist: join(folder, "dist"),
    kept: join(folder, "cache/before.json"),
    pauseMs: 1,
    waitMs: 100,
  };
  mkdirSync(where.dist);
});
afterEach(async () => {
  rmSync(join(where.dist, ".."), { recursive: true });
  await new Promise((done) => server.close(done));
});

function build(marks: Marks, from: object = {}) {
  const write = (file: string, data: object) => {
    writeFileSync(join(where.dist, file), JSON.stringify(data));
  };
  write("built-from.json", { site: "live", sample: false, ...from });
  write("page-marks.json", marks);
}
const NEW = { "/": "a", "/about/": "B", "/terms/": "c" };

test("after a deploy only the changed pages are sent, once, with the key", async () => {
  build(NEW);
  await remember(where);
  shown = NEW;
  expect(await send(where)).toContain("sent 2 changed addresses");
  expect(sent).toEqual([
    {
      type: "application/json; charset=utf-8",
      body: {
        host: "tarcare.com",
        key: KEY,
        urlList: ["https://tarcare.com/about/", "https://tarcare.com/terms/"],
      },
    },
  ]);
  await expect(send(where)).rejects.toThrow("before the deploy");
  expect(sent).toHaveLength(1);
});

test("the first time, when the site has no marks yet, every page is sent", async () => {
  shown = null;
  build(NEW);
  await remember(where);
  shown = NEW;
  expect(await send(where)).toContain("sent 3");
});

test("nothing is sent when no page changed", async () => {
  build(shown ?? {});
  await remember(where);
  expect(await send(where)).toContain("no page changed");
  expect(sent).toEqual([]);
});

test("a site that is down is not taken for a new one, and an older note does not stay", async () => {
  build(NEW);
  await remember(where);
  answers.marks = 500;
  await expect(remember(where)).rejects.toThrow("answered 500");
  expect(existsSync(where.kept)).toBe(false);
  await expect(send(where)).rejects.toThrow("before the deploy");
  expect(sent).toEqual([]);
});

test("nothing is sent while tarcare.com does not show this build", async () => {
  build(NEW);
  await remember(where);
  await expect(send(where)).rejects.toThrow("does not show this build");
  expect(sent).toEqual([]);
});

test("a slow site does not make the wait for this build longer", async () => {
  build(NEW);
  await remember(where);
  asked = 0;
  slowMs = 60;
  await expect(send(where)).rejects.toThrow("does not show this build");
  expect(asked).toBeLessThanOrEqual(2);
});

test("a request that IndexNow refuses can be tried again", async () => {
  build(NEW);
  await remember(where);
  shown = NEW;
  answers.indexNow = 429;
  await expect(send(where)).rejects.toThrow("answered 429 to 2 addresses");
  answers.indexNow = 202;
  expect(await send(where)).toContain("sent 2");
});

test("a dry run prints what a deploy would send, and sends nothing", async () => {
  build(NEW);
  expect(await preview(where)).toBe(
    "https://tarcare.com/about/\nhttps://tarcare.com/terms/\nIndexNow would get 2 addresses. Nothing was sent.",
  );
  expect(sent).toEqual([]);
  expect(existsSync(where.kept)).toBe(false);
});

test.each([
  ["dev", { site: "dev" }, "for the dev site"],
  ["this computer", { site: "local", sample: true }, "for the local site"],
  ["tarcare.com with the made-up listings", { sample: true }, "made-up"],
])("a build for %s asks nobody and sends nothing", async (_, from, why) => {
  build(NEW, from);
  // As if one was left from a deploy.
  mkdirSync(join(where.kept, ".."));
  for (const step of [send, preview, remember]) {
    writeFileSync(where.kept, "{}");
    await expect(step(where)).rejects.toThrow(why);
  }
  expect(asked).toBe(0);
  expect(sent).toEqual([]);
});

// In an empty folder, so that it can never reach the real ones.
test.each(["before", "send", "dry-run"])(
  "when `%s` cannot go on, it says so in one line",
  (step) => {
    const run = join(import.meta.dirname, "run.ts");
    const printed = execFileSync("node", [run, step], { cwd: where.dist, encoding: "utf8" });
    expect(printed).toBe(
      "IndexNow was not told, and the site is not affected. Nothing is built.\n",
    );
  },
);

test("only the deploy of tarcare.com runs it, and goes on without it", () => {
  const { scripts } = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>;
  };
  const users = Object.keys(scripts).filter((name) => scripts[name]?.includes("pnpm indexnow"));
  expect(users).toEqual(["deploy:live"]);
  // The first one comes before the database is filled, so that a slow answer never keeps the new database
  // with the old pages.
  expect(scripts["deploy:live"]).toMatch(
    / && \(pnpm indexnow before \|\| true\) && pnpm db:live && wrangler deploy --env= && \(pnpm indexnow send \|\| true\)$/,
  );
  expect(LIVE.served).toBe("https://tarcare.com");
});
