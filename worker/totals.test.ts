import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import app from "./index.ts";
import { allow, asD1, migrated, refuse } from "./made-up.ts";

let database: DatabaseSync;
let after: Promise<unknown>[];
const said = vi.spyOn(console, "error");

beforeEach(() => {
  database = migrated();
  // Two towns of the same name, each with its hospital, and an infirmary that is closer to one.
  database.exec(`INSERT INTO places (id, name, kind, level, town, area, lat, lon) VALUES
    (1, 'A', 'hospital', 1, 'San Juan', 'San Juan, Metro Manila', 14.6, 121.03),
    (2, 'B', 'hospital', 1, 'San Juan', 'San Juan, Batangas', 13.83, 121.4),
    (3, 'C', 'infirmary', NULL, 'Rosario', 'Rosario, Batangas', 13.85, 121.2)`);
  after = [];
  said.mockReset();
  // Already 25 December in Manila.
  vi.useFakeTimers({ now: new Date("2026-12-24T16:30:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const DAY = "2026-12-25";
const MANILA = { lat: 14.5987, lon: 121.0312 };
const BATANGAS = { lat: 13.8512, lon: 121.2034 };
// Across the sea from what we list.
const DUMAGUETE = { lat: 9.307, lon: 123.308 };

const send = (path: string, body: unknown, change: object = {}, type = "application/json") =>
  app.request(
    path,
    {
      method: "POST",
      headers: { "Content-Type": type, "CF-Connecting-IP": "192.0.2.7", "User-Agent": "Phone" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    { DB: asD1(database), LOOKS: allow, TOTALS: allow, ...change },
    { waitUntil: (one) => after.push(one), passThroughOnException: vi.fn(), props: {} },
  );
const search = (body: object, change?: object) => send("/api/nearby", body, change);
const tap = (kind: unknown, change?: object) => send("/api/tap", JSON.stringify(kind), change);

async function kept(table: "searches" | "taps") {
  await Promise.all(after);
  return database.prepare(`SELECT * FROM ${table}`).all();
}

test("a search adds 1 for its day, its HMO and the town of the nearest ER, and keeps no more", async () => {
  await search({ ...MANILA, hmo: "icare" });
  await search({ ...MANILA, hmo: "icare", except: 1 });
  await search({ ...MANILA, hmo: "maxicare" });
  await search(MANILA);
  // The infirmary beside them is not an ER.
  await search({ ...BATANGAS, hmo: "icare" });
  const town = "San Juan, Metro Manila";
  expect(await kept("searches")).toEqual([
    { day: DAY, hmo: "icare", town: "San Juan, Batangas", number: 1 },
    { day: DAY, hmo: "icare", town, number: 2 },
    { day: DAY, hmo: "maxicare", town, number: 1 },
    { day: DAY, hmo: "none", town, number: 1 },
  ]);
  vi.setSystemTime(new Date("2026-12-25T16:00:00Z"));
  await search({ ...MANILA, hmo: "icare" });
  expect(await kept("searches")).toContainEqual({
    day: "2026-12-26",
    hmo: "icare",
    town,
    number: 1,
  });
});

test("a search outside our area has no town, and one that is wrong is not counted", async () => {
  await search({ ...DUMAGUETE, hmo: "icare" });
  await search({ lat: "14.6", lon: 121.03 });
  await search({ ...MANILA, hmo: "'; DROP TABLE searches; --" });
  expect(await kept("searches")).toEqual([{ day: DAY, hmo: "icare", town: "none", number: 1 }]);
});

test("the answer does not say what the totals need", async () => {
  const { er } = await (await search(MANILA)).json<{ er: object }>();
  expect(er).toMatchObject({ id: 1, town: "San Juan" });
  expect(er).not.toHaveProperty("area");
});

test("a tap adds 1 for its day and kind, and keeps no more", async () => {
  for (const kind of ["call", "directions", "share", "call"])
    expect((await tap(kind)).status).toBe(204);
  expect(await kept("taps")).toEqual([
    { day: DAY, kind: "call", number: 2 },
    { day: DAY, kind: "directions", number: 1 },
    { day: DAY, kind: "share", number: 1 },
  ]);
});

test("nothing but the kind of a tap is taken", async () => {
  const wrong = ["report", "", "Call", null, 1, ["call"], { kind: "call" }];
  for (const kind of wrong) expect((await tap(kind)).status).toBe(400);
  expect((await send("/api/tap", "call")).status).toBe(400);
  expect((await tap(`call${" ".repeat(100)}`)).status).toBe(413);
  // The only types that another website can send without asking.
  expect((await send("/api/tap", '"call"', {}, "text/plain")).status).toBe(415);
  expect(await kept("taps")).toEqual([]);
});

test("another website cannot add searches through the people who visit it", async () => {
  expect((await send("/api/nearby", MANILA, {}, "text/plain")).status).toBe(415);
  expect(await kept("searches")).toEqual([]);
});

const dropped = () => {
  database.exec("DROP TABLE searches; DROP TABLE taps");
  return {};
};
const withRun = (run: () => Promise<unknown>) => () => ({
  DB: { prepare: () => ({ bind: () => ({ run }) }) },
});
const fail = () => Promise.reject(new TypeError("icare, 192.0.2.7"));
const broken: [string, () => object, string[]][] = [
  ["the tables are missing", dropped, ["Error", "Error"]],
  ["the database throws", withRun(fail), ["TypeError", "TypeError"]],
  ["the database never answers", withRun(() => new Promise(() => undefined)), []],
  ["the limit fails", () => ({ TOTALS: { limit: fail } }), ["TypeError", "TypeError"]],
];
test.each(broken)("when %s, people get the same answer", async (_, breakIt, names) => {
  said.mockImplementation(() => undefined);
  const wanted = { ...MANILA, hmo: "icare" };
  const good = await (await search(wanted)).text();
  await Promise.all(after);
  const change = breakIt();
  const response = await search(wanted, change);
  expect([response.status, await response.text()]).toEqual([200, good]);
  expect((await tap("call", change)).status).toBe(204);
  await new Promise(setImmediate);
  // Never what the error says, which could have what was asked.
  expect(said.mock.calls).toEqual(names.map((name) => ["Not counted", name]));
});

test("a flood does not use up what the database may write in a day", async () => {
  const keys: string[] = [];
  const TOTALS = {
    limit: ({ key }: { key: string }) => {
      keys.push(key);
      return Promise.resolve({ success: key.startsWith("/api/") });
    },
  };
  expect((await search(MANILA, { TOTALS })).status).toBe(200);
  expect((await tap("call", { TOTALS })).status).toBe(204);
  expect([await kept("searches"), await kept("taps")]).toEqual([[], []]);
  // One count for everyone, so that it holds for many networks at once.
  expect(keys).toEqual(["searches", "/api/tap 192.0.2.7", "taps"]);
  expect((await tap("call", { TOTALS: refuse })).status).toBe(429);
});
