import { setTimeout as wait } from "node:timers/promises";
import { afterEach, expect, test, vi } from "vitest";
import { faultsOf } from "./faults.ts";

vi.mock("node:timers/promises");
vi.mock("./faults.ts");

const { argv, exitCode } = process;
afterEach(() => {
  Object.assign(process, { argv, exitCode });
  vi.restoreAllMocks();
});

// How often it asks, and how long it waits in all, when the first tries find a fault.
async function runWith(faulty: number) {
  vi.resetModules();
  vi.spyOn(console, "warn").mockReturnValue();
  vi.spyOn(console, "error").mockReturnValue();
  vi.spyOn(console, "log").mockReturnValue();
  process.argv = ["node", "check.ts"];
  let tries = 0;
  vi.mocked(faultsOf).mockImplementation(() => {
    tries += 1;
    return Promise.resolve(tries <= faulty ? ["/ answers 500"] : []);
  });
  let waited = 0;
  vi.mocked(wait).mockImplementation((ms = 0) => {
    waited += ms;
    return Promise.resolve();
  });
  await import("./check.ts");
  return { tries, waited, failed: process.exitCode === 1 };
}

test("a site without a fault is asked once", async () => {
  expect(await runWith(0)).toEqual({ tries: 1, waited: 0, failed: false });
  expect(faultsOf).toHaveBeenCalledWith("https://tarcare.com");
});

test("a fault that is over by the last try fails nothing", async () => {
  expect(await runWith(3)).toEqual({ tries: 4, waited: 90_000, failed: false });
});

test("a fault that stays fails the run", async () => {
  expect(await runWith(Infinity)).toEqual({ tries: 4, waited: 90_000, failed: true });
});
