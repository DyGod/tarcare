import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import app from "./index.ts";
import { allow, asD1, migrated, refuse } from "./made-up.ts";

let database: DatabaseSync;
let after: Promise<unknown>[];
const said = vi.spyOn(console, "error");
const full = vi.spyOn(console, "warn");

beforeEach(() => {
  database = migrated();
  // Two towns of the same name, each with its hospital, and an infirmary that is closer to one.
  database.exec(`INSERT INTO places (id, name, kind, level, town, area, lat, lon) VALUES
    (1, 'A', 'hospital', 1, 'San Juan', 'San Juan, Metro Manila', 14.6, 121.03),
    (2, 'B', 'hospital', 1, 'San Juan', 'San Juan, Batangas', 13.83, 121.4),
    (3, 'C', 'infirmary', NULL, 'Rosario', 'Rosario, Batangas', 13.85, 121.2)`);
  // Only icare is listed, in both hospitals, and the one in Batangas is a long way from the infirmary.
  database.exec(`INSERT INTO listings (place, hmo, source, page, checked) VALUES
    (1, 'icare', 'call', NULL, '2026-12-01'), (2, 'icare', 'call', NULL, '2026-12-01')`);
  after = [];
  said.mockReset();
  full.mockReset();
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
const HONG_KONG = { lat: 22.3, lon: 114.17 };

const send = (path: string, body: unknown, change: object = {}, type = "application/json") =>
  app.request(
    path,
    {
      method: "POST",
      headers: { "Content-Type": type, "CF-Connecting-IP": "192.0.2.7", "User-Agent": "Phone" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    { DB: asD1(database), LOOKS: allow, TOTALS: allow, TAPS: allow, ...change },
    { waitUntil: (one) => after.push(one), passThroughOnException: vi.fn(), props: {} },
  );
const opened = (change?: object) => send("/api/opened", '"opened"', change);
const search = (body: object, change?: object) => send("/api/nearby", body, change);
const tap = (kind: unknown, page: unknown, change?: object) =>
  send("/api/tap", { kind, page }, change);

async function kept(table: "searches" | "taps" | "report_steps") {
  await Promise.all(after);
  return database.prepare(`SELECT * FROM ${table}`).all();
}

test("a search adds 1 for its day, its HMO, the town of the nearest ER and what it found, and keeps no more", async () => {
  await search({ ...MANILA, hmo: "icare" });
  await search({ ...MANILA, hmo: "icare", except: 1 });
  await search({ ...MANILA, hmo: "maxicare" });
  await search(MANILA);
  // The infirmary beside them is not an ER.
  await search({ ...BATANGAS, hmo: "icare" });
  const town = "San Juan, Metro Manila";
  expect(await kept("searches")).toEqual([
    { day: DAY, hmo: "icare", town: "San Juan, Batangas", found: "far", number: 1 },
    { day: DAY, hmo: "icare", town, found: "near", number: 1 },
    // The hospital that they know is not counted, and the other is over 50 km away.
    { day: DAY, hmo: "icare", town, found: "none", number: 1 },
    { day: DAY, hmo: "maxicare", town, found: "none", number: 1 },
    { day: DAY, hmo: "none", town, found: "no-hmo", number: 1 },
  ]);
  vi.setSystemTime(new Date("2026-12-25T16:00:00Z"));
  await search({ ...MANILA, hmo: "icare" });
  expect(await kept("searches")).toContainEqual({
    day: "2026-12-26",
    hmo: "icare",
    town,
    found: "near",
    number: 1,
  });
});

test("a search outside the Philippines has no town, and one that is wrong is not counted", async () => {
  await search({ ...HONG_KONG, hmo: "icare" });
  await search({ lat: "14.6", lon: 121.03 });
  await search({ ...MANILA, hmo: "'; DROP TABLE searches; --" });
  expect(await kept("searches")).toEqual([
    { day: DAY, hmo: "icare", town: "none", found: "none", number: 1 },
  ]);
});

test("the answer does not say what the totals need", async () => {
  const { er } = await (await search(MANILA)).json<{ er: object }>();
  expect(er).toMatchObject({ id: 1, town: "San Juan" });
  expect(er).not.toHaveProperty("area");
});

test("a tap adds 1 for its day, its kind and the kind of page, and keeps no more", async () => {
  for (const [kind, page] of [
    ["call", "hospital"],
    ["directions", "er-tl"],
    ["share", "hospital"],
    ["call", "hospital"],
    ["call", "home"],
    ["call", "er"],
  ])
    expect((await tap(kind, page)).status).toBe(204);
  expect(await kept("taps")).toEqual([
    { day: DAY, kind: "call", page: "er", number: 1 },
    { day: DAY, kind: "call", page: "home", number: 1 },
    { day: DAY, kind: "call", page: "hospital", number: 2 },
    { day: DAY, kind: "directions", page: "er-tl", number: 1 },
    { day: DAY, kind: "share", page: "hospital", number: 1 },
  ]);
});

test("nothing but the kind of a tap and of its page is taken", async () => {
  const wrong = [
    ["report", "home"],
    ["", "home"],
    ["Call", "home"],
    [null, "home"],
    [["call"], "home"],
    ["call", "/hospitals/659/"],
    ["call", "659"],
    ["call", ""],
    ["call", "Home"],
    ["call", null],
    ["call", undefined],
    ["call", { page: "home" }],
  ];
  for (const [kind, page] of wrong) expect((await tap(kind, page)).status).toBe(400);
  for (const body of ['"call"', "call", "null", "[]", '{"kind":"call"}', '{"page":"home"}'])
    expect((await send("/api/tap", body)).status).toBe(400);
  // Nothing more may come with them.
  const more = { kind: "call", page: "home", hospital: 659 };
  expect((await send("/api/tap", more)).status).toBe(400);
  const long = `{"kind":"call","page":"home"${" ".repeat(100)}}`;
  expect((await send("/api/tap", long)).status).toBe(413);
  // The only types that another website can send without asking.
  const sent = '{"kind":"call","page":"home"}';
  expect((await send("/api/tap", sent, {}, "text/plain")).status).toBe(415);
  expect(await kept("taps")).toEqual([]);
});

test("another website cannot add searches through the people who visit it", async () => {
  expect((await send("/api/nearby", MANILA, {}, "text/plain")).status).toBe(415);
  expect(await kept("searches")).toEqual([]);
});

const dropped = () => {
  database.exec("DROP TABLE searches; DROP TABLE taps; DROP TABLE report_steps");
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
  expect((await tap("call", "home", change)).status).toBe(204);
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
  expect((await tap("call", "home", { TOTALS })).status).toBe(204);
  expect((await opened({ TOTALS })).status).toBe(204);
  expect(await kept("searches")).toEqual([]);
  expect(await kept("taps")).toEqual([]);
  expect(await kept("report_steps")).toEqual([]);
  // One count for everyone for each kind, so that it holds for many networks at once. The network of
  // a tap and of an opened form is counted before, in TAPS.
  expect(keys).toEqual(["searches", "taps", "opened"]);
  expect((await tap("call", "home", { TAPS: refuse })).status).toBe(429);
  expect((await opened({ TAPS: refuse })).status).toBe(429);
});

test("a total that the limit stops is logged as only which kind it was", async () => {
  const TOTALS = { limit: () => Promise.resolve({ success: false }) };
  await search({ ...MANILA, hmo: "icare" }, { TOTALS });
  await tap("call", "home", { TOTALS });
  await opened({ TOTALS });
  await Promise.all(after);
  expect(full.mock.calls).toEqual([
    ["Not counted: the limit for searches is full"],
    ["Not counted: the limit for taps is full"],
    ["Not counted: the limit for opened is full"],
  ]);
  expect(said).not.toHaveBeenCalled();
});

test("the form that is opened adds 1 for its day and step, and keeps no more", async () => {
  expect((await opened()).status).toBe(204);
  expect((await opened()).status).toBe(204);
  expect(await kept("report_steps")).toEqual([{ day: DAY, step: "opened", number: 2 }]);
});

test("nothing but the word 'opened' counts a form as opened", async () => {
  for (const body of ['"sent"', '"Opened"', "opened", "null", "{}", '{"step":"opened"}', "true"])
    expect((await send("/api/opened", body)).status).toBe(400);
  expect((await send("/api/opened", '"opened"', {}, "text/plain")).status).toBe(415);
  expect(await kept("report_steps")).toEqual([]);
});
