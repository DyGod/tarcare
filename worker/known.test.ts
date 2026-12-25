import { afterEach, beforeEach, expect, test, vi } from "vitest";
import app from "./index.ts";
import { remembered } from "./known.ts";
import { allow, refuse } from "./made-up.ts";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const PLACE = { id: 1, name: "A", kind: "hospital", level: 1, town: "B", lat: 14.56, lon: 121.07 };
const tables = [
  { results: [{ ...PLACE, phone_show: "(02) 8123 4567", phone_dial: "+63281234567" }] },
  { results: [{ place: 1, hmo: "maxicare", checked: "2026-12-22" }] },
];
const request = { waitUntil: vi.fn(), passThroughOnException: vi.fn(), props: {} };

// A database that only counts how often it is read.
function counted(batch = vi.fn(() => Promise.resolve(tables))) {
  const db: unknown = { prepare: (text: string) => text, batch };
  return { db: db as D1Database, batch };
}

test("reads once for everyone who asks within 5 minutes", async () => {
  const known = remembered();
  const { db, batch } = counted();
  const [first, second] = await Promise.all([known(db, request), known(db, request)]);
  expect(second).toBe(first);
  vi.advanceTimersByTime(299_000);
  expect(await known(db, request)).toBe(first);
  expect(batch).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(2_000);
  await known(db, request);
  expect(batch).toHaveBeenCalledTimes(2);
});

test("does not remember a failed read", async () => {
  const known = remembered();
  const { db, batch } = counted();
  batch.mockRejectedValueOnce(new Error("Down"));
  await expect(known(db, request)).rejects.toThrow("Down");
  batch.mockResolvedValueOnce([{ results: [] }, { results: [] }]);
  await expect(known(db, request)).rejects.toThrow("no places");
  expect((await known(db, request)).places).toHaveLength(1);
});

test("does not wait long for a read that hangs", async () => {
  const known = remembered();
  const { db, batch } = counted();
  batch.mockReturnValueOnce(new Promise(() => undefined));
  void known(db, request);
  vi.advanceTimersByTime(5_000);
  expect((await known(db, request)).places).toHaveLength(1);
});

test("one HMO's days never show for another", async () => {
  const env: object = { DB: counted().db, LOOKS: allow, TOTALS: refuse };
  const checkedFor = async (hmo?: string) => {
    const body = JSON.stringify({ lat: 14.5605, lon: 121.0765, hmo });
    const headers = { "Content-Type": "application/json" };
    const init = { method: "POST", headers, body };
    const response = await app.request("/api/nearby", init, env, request);
    const { er } = await response.json<{ er: object }>();
    return er;
  };
  const phone = { show: "(02) 8123 4567", dial: "+63281234567" };
  expect(await checkedFor("maxicare")).toMatchObject({ phone, checked: "2026-12-22" });
  expect(await checkedFor("avega")).toMatchObject({ phone, checked: null });
  expect(await checkedFor()).toMatchObject({ phone, checked: null });
});
