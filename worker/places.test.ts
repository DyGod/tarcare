import { expect, test } from "vitest";
import app from "./index.ts";
import { allow, asD1, migrated, refuse } from "./made-up.ts";

const database = migrated();
database.exec(`INSERT INTO places (id, name, kind, level, town, area, lat, lon) VALUES
  (1, 'A', 'hospital', 1, 'Pasig', 'Pasig, Metro Manila', 14.6, 121.03),
  (2, 'B', 'hospital', 1, 'San Fernando', 'San Fernando, Pampanga', 15.03, 120.69)`);

const send = (path: string, body: object, change: object) =>
  app.request(
    path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.7" },
      body: JSON.stringify(body),
    },
    {
      DB: asD1(database),
      LOOKS: allow,
      PLACES: allow,
      ALL_PLACES: allow,
      TOTALS: allow,
      TAPS: allow,
      ...change,
    },
    { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} },
  );

test("the nearest ER still answers when every other limit is used up", async () => {
  const change = {
    ...{ PLACES: refuse, ALL_PLACES: refuse, REPORTS: refuse, TOTALS: refuse, TAPS: refuse },
  };
  for (const path of ["/api/places", "/api/tap", "/api/opened", "/api/report"])
    expect([path, (await send(path, {}, change)).status]).toEqual([path, 429]);
  const response = await send("/api/nearby", { lat: 14.56, lon: 121.07 }, change);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ er: { id: 1 } });
});

test("all place searches together have one count, which a network over its own does not use", async () => {
  const keys: string[] = [];
  const counting = (success: boolean) => ({
    limit: ({ key }: { key: string }) => {
      keys.push(key);
      return Promise.resolve({ success });
    },
  });
  const ask = (own: boolean, all: boolean) =>
    send("/api/places", { slug: "1" }, { PLACES: counting(own), ALL_PLACES: counting(all) });
  expect((await ask(false, true)).status).toBe(429);
  expect(keys).toEqual(["/api/places 192.0.2.7"]);
  const full = await ask(true, false);
  expect([full.status, full.headers.get("Retry-After")]).toEqual([429, "60"]);
  expect(keys.slice(1)).toEqual(["/api/places 192.0.2.7", "places"]);
  expect((await ask(true, true)).status).toBe(200);
});

test("a hospital that an address calls by its number comes with its province", async () => {
  const response = await send("/api/places", { slug: "2" }, {});
  const [name, area, slug] = ["B", "San Fernando, Pampanga", "2"];
  expect(await response.json()).toEqual({
    spots: [{ name, area, slug, kind: "hospital", place: 2, lat: 15.03, lon: 120.69 }],
  });
  expect((await send("/api/places", { slug: "01" }, {})).status).toBe(400);
});
