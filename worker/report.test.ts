import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { manilaDay } from "../src/rules/report.ts";
import app from "./index.ts";
import { networkOf } from "./limit.ts";
import { allow, asD1, migrated, refuse } from "./made-up.ts";

let database: DatabaseSync;
let after: Promise<unknown>[];
const kept = () => database.prepare("SELECT * FROM reports").all();
// What the form of a report was counted as, once the answer has gone.
const steps = async () => {
  await Promise.all(after);
  return database.prepare("SELECT step, number FROM report_steps ORDER BY step").all();
};

beforeEach(() => {
  database = migrated();
  after = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// The built site, where only one place has a page.
const ASSETS = {
  fetch: ({ url }: Request) =>
    Promise.resolve(new Response(null, { status: url.endsWith("/hospitals/12/") ? 200 : 404 })),
};
const today = manilaDay(new Date());
const good = {
  place: 12,
  hmo: "maxicare",
  accepted: "yes",
  day: today,
  how: "told",
  link: "https://example.com/hmos",
  comments: "",
  took: 9_000,
};

function send(body: unknown, change: object = {}, headers: Record<string, string> = {}) {
  const env: object = {
    ...{ DB: asD1(database), ASSETS, LOOKS: allow, REPORTS: allow, TOTALS: allow },
    ...change,
  };
  return app.request(
    "/api/report",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.7", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    env,
    { waitUntil: (one) => after.push(one), passThroughOnException: vi.fn(), props: {} },
  );
}

test("keeps the fields of the form and the time it came, and nothing else", async () => {
  const response = await send({ ...good, name: "Ana", id: 99, came: "2020-01-01" });
  expect([response.status, await response.json()]).toEqual([200, { sent: true }]);
  const { place, hmo, day, how, link } = good;
  expect(kept()).toEqual([
    {
      id: 1,
      came: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/) as string,
      ...{ place, hmo, accepted: 1, day, how, link },
    },
  ]);
});

test("keeps a report sent again once, until 10 minutes have passed", async () => {
  await send(good);
  expect((await send(good)).status).toBe(200);
  expect(kept()).toHaveLength(1);
  await send({ ...good, accepted: "no" });
  await send({ ...good, link: "" });
  await send({ ...good, link: "" });
  expect(kept()).toHaveLength(3);
  database.exec("UPDATE reports SET came = strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-11 minutes')");
  await send(good);
  expect(kept()).toHaveLength(4);
});

// Its sender is thanked too, so nobody would notice that it was dropped.
test.each(["place = 13", "hmo = 'avega'", "day = '2026-01-01'", "how = 'saw'"])(
  "a report is no copy of one with %s",
  async (other) => {
    await send(good);
    database.exec(`UPDATE reports SET ${other}`);
    await send(good);
    expect(kept()).toHaveLength(2);
  },
);

test("keeps at most 20 reports a day about one place and HMO, and still says thank you", async () => {
  const links = Array.from({ length: 22 }, (_, i) => `https://example.com/${i}`);
  for (const link of links) expect((await send({ ...good, link })).status).toBe(200);
  expect(kept()).toHaveLength(20);
  await send({ ...good, hmo: "avega" });
  expect(kept()).toHaveLength(21);
  database.exec("UPDATE reports SET place = 13");
  await send(good);
  expect(kept()).toHaveLength(22);
  database.exec("UPDATE reports SET came = strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-25 hours')");
  await send(good);
  expect(kept()).toHaveLength(23);
});

test("keeps at most 200 reports a day in all, and then says so", async () => {
  database.exec(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 199)
    INSERT INTO reports (place, hmo, accepted, day, how) SELECT i + 100, 'avega', 1, '${today}', 'told' FROM n`);
  expect((await send(good)).status).toBe(200);
  expect(kept()).toHaveLength(200);
  const full = await send({ ...good, hmo: "avega" });
  expect([full.status, await full.json()]).toEqual([
    503,
    { problems: { form: expect.stringContaining("write to support@tarcare.com") as string } },
  ]);
  expect(kept()).toHaveLength(200);
  // As after a lost answer. This one was kept.
  expect((await send(good)).status).toBe(200);
  expect(kept()).toHaveLength(200);
  // The oldest one is now more than a day ago.
  database.exec(
    "UPDATE reports SET came = strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-25 hours') WHERE id = 1",
  );
  expect((await send({ ...good, hmo: "avega" })).status).toBe(200);
  expect(kept()).toHaveLength(201);
});

test("still says thank you for one of 20 about the same place and HMO when the day is full", async () => {
  database.exec(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
    INSERT INTO reports (place, hmo, accepted, day, how)
    SELECT iif(i <= 20, 12, i + 100), 'maxicare', 0, '${today}', 'told' FROM n`);
  expect((await send(good)).status).toBe(200);
  expect(kept()).toHaveLength(200);
});

test("changes nothing that the site shows", async () => {
  const shown = () =>
    ["places", "listings"].map((table) => database.prepare(`SELECT * FROM ${table}`).all());
  database.exec("INSERT INTO listings VALUES (12, 'maxicare', 'call', NULL, '2026-12-01')");
  const before = shown();
  for (const accepted of ["no", "yes"]) await send({ ...good, accepted });
  expect(kept()).toHaveLength(2);
  expect(shown()).toEqual(before);
});

test("refuses what is wrong, beside its field, and keeps nothing", async () => {
  const wrong: [unknown, string[]][] = [
    [{ ...good, place: 999_999 }, ["place"]],
    [{ ...good, link: "javascript:alert(1)" }, ["link"]],
    [{ ...good, hmo: "'; DROP TABLE reports; --", day: "" }, ["hmo", "day"]],
    [{ took: 9_000 }, ["place", "hmo", "accepted", "day", "how"]],
  ];
  for (const [body, fields] of wrong) {
    const response = await send(body);
    const { problems } = await response.json<{ problems: object }>();
    expect([response.status, Object.keys(problems)]).toEqual([400, fields]);
  }
  expect((await send({ ...good, link: "a".repeat(9_000) })).status).toBe(413);
  // The only types another website can send without asking.
  expect((await send(good, {}, { "Content-Type": "text/plain" })).status).toBe(415);
  expect(kept()).toEqual([]);
});

test("a robot is not told which check it failed", async () => {
  const answers: [number, string][] = [];
  const answerTo = async (body: unknown, env = {}) => {
    const response = await send(body, env);
    answers.push([response.status, await response.text()]);
  };
  for (const body of [
    { ...good, comments: "Buy now" },
    { ...good, took: 300 },
    { ...good, took: undefined },
    { ...good, place: 0, comments: "Buy now" },
    "not JSON",
  ])
    await answerTo(body);
  await answerTo(good, { TURNSTILE_SECRET: "x" });
  expect(answers[0]?.[0]).toBe(403);
  expect(answers).toEqual(answers.map(() => answers[0]));
  expect(kept()).toEqual([]);
});

// Cloudflare's published test key, which always passes.
const TURNSTILE_SECRET = "1x0000000000000000000000000000000AA";
const withToken = { ...good, "cf-turnstile-response": "XXXX.DUMMY.TOKEN.XXXX" };

test("asks Cloudflare nothing without a Turnstile key", async () => {
  const fetched = vi.fn();
  vi.stubGlobal("fetch", fetched);
  expect((await send(withToken)).status).toBe(200);
  expect(fetched).not.toHaveBeenCalled();
});

test("with a Turnstile key, keeps only what Cloudflare says a person sent", async () => {
  const fetched = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetched);
  const passed = { success: true, action: "report", hostname: "localhost" };
  for (const answer of [
    { ...passed, success: false },
    // From another form, or from a page that someone else made with our site key.
    { ...passed, action: "login" },
    { ...passed, hostname: "example.com" },
    { success: true },
  ]) {
    fetched.mockResolvedValueOnce(Response.json(answer));
    expect((await send(withToken, { TURNSTILE_SECRET })).status).toBe(403);
  }
  const long = { ...good, "cf-turnstile-response": "a".repeat(2_049) };
  expect((await send(long, { TURNSTILE_SECRET })).status).toBe(403);
  expect(fetched).toHaveBeenCalledTimes(4);
  expect(kept()).toEqual([]);
  fetched.mockResolvedValueOnce(Response.json(passed));
  expect((await send(withToken, { TURNSTILE_SECRET })).status).toBe(200);
  expect(kept()).toHaveLength(1);
  const [address, request] = fetched.mock.calls[4] ?? [];
  expect(address).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
  // No IP address goes with it.
  expect(JSON.parse(request?.body as string)).toEqual({
    secret: TURNSTILE_SECRET,
    response: "XXXX.DUMMY.TOKEN.XXXX",
  });
});

test("keeps nothing when Cloudflare cannot be asked", async () => {
  const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Down")));
  expect((await send(withToken, { TURNSTILE_SECRET })).status).toBe(500);
  expect(kept()).toEqual([]);
  // Only the kind of error is logged, never what was sent.
  expect(said.mock.calls).toEqual([["TypeError"]]);
});

const paths = [...new Set(app.routes.map(({ path }) => path))].filter((path) => path !== "/api/*");

test("no address of the API takes what another website can send without asking", async () => {
  expect(paths).toContain("/api/places");
  // It is refused before it is counted, or it would use up the limits of whoever opens that website.
  const env = {
    LOOKS: refuse,
    PLACES: refuse,
    ALL_PLACES: refuse,
    REPORTS: refuse,
    TOTALS: refuse,
    TAPS: refuse,
  };
  for (const path of paths)
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) {
      const request = { method: "POST", headers: { "Content-Type": type }, body: "{}" };
      expect([path, (await app.request(path, request, env)).status]).toEqual([path, 415]);
    }
});

test("every address of the API is limited, by network, with its own count", async () => {
  const keys: string[] = [];
  const full = {
    limit: ({ key }: { key: string }) => {
      keys.push(key);
      return Promise.resolve({ success: false });
    },
  };
  for (const path of paths) {
    const response = await app.request(
      path,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "2001:db8:1:2:3:4:5:6",
        },
      },
      { LOOKS: full, PLACES: full, ALL_PLACES: full, REPORTS: full, TAPS: full },
    );
    expect([response.status, response.headers.get("Retry-After")]).toEqual([429, "60"]);
  }
  expect(keys).toEqual(paths.map((path) => `${path} 2001:db8:1:2`));
});

test("people still get an answer when counting fails", async () => {
  const broken = { limit: () => Promise.reject(new Error("Down")) };
  expect((await send(good, { REPORTS: broken })).status).toBe(200);
});

test.each([
  ["192.0.2.7", "192.0.2.7"],
  ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
  ["2001:db8:1:2::1", "2001:db8:1:2"],
  ["2001:db8::1", "2001:db8"],
  ["::1", ""],
])("counts %s as %s", (address, network) => {
  expect(networkOf(address)).toBe(network);
});

test("the steps of the form are counted: sent, also when it is a double, and refused by each check", async () => {
  await send(good);
  // A double is dropped quietly, and its sender is thanked, so it is counted as sent too.
  expect((await send(good)).status).toBe(200);
  expect(kept()).toHaveLength(1);
  expect(await steps()).toEqual([{ step: "sent", number: 2 }]);
  // The robot check, and Turnstile.
  expect((await send({ ...good, comments: "Buy now" })).status).toBe(403);
  expect((await send({ ...good, took: 300 })).status).toBe(403);
  const fetched = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ success: false })));
  vi.stubGlobal("fetch", fetched);
  expect((await send(good, { TURNSTILE_SECRET: "x" })).status).toBe(403);
  expect(await steps()).toEqual([
    { step: "refused", number: 3 },
    { step: "sent", number: 2 },
  ]);
});

test("the limit for a day counts as refused, and a mistake that they can correct counts as none", async () => {
  database.exec(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
    INSERT INTO reports (place, hmo, accepted, day, how) SELECT i + 100, 'avega', 1, '${today}', 'told' FROM n`);
  expect((await send({ ...good, hmo: "avega" })).status).toBe(503);
  expect(await steps()).toEqual([{ step: "refused", number: 1 }]);
  database.exec("DELETE FROM report_steps");
  for (const body of [
    { ...good, place: 999_999 },
    { ...good, link: "javascript:alert(1)" },
    { took: 9_000 },
  ])
    expect((await send(body)).status).toBe(400);
  expect((await send({ ...good, link: "a".repeat(9_000) })).status).toBe(413);
  expect((await send(good, {}, { "Content-Type": "text/plain" })).status).toBe(415);
  expect((await send(good, { REPORTS: refuse })).status).toBe(429);
  expect(await steps()).toEqual([]);
});

test("a failure to ask Turnstile is not counted as a step, and the answer is as before", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Down")));
  expect((await send(withToken, { TURNSTILE_SECRET })).status).toBe(500);
  expect(await steps()).toEqual([]);
});

test("the words of a refusal are the same, whatever is counted", async () => {
  const full = { limit: () => Promise.resolve({ success: false }) };
  const wording = async (change: object) => {
    const response = await send({ ...good, comments: "Buy now" }, change);
    return [response.status, await response.text()];
  };
  expect(await wording({ TOTALS: full })).toEqual(await wording({}));
  expect(await steps()).toEqual([{ step: "refused", number: 1 }]);
});
