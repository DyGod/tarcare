import { afterEach, expect, test, vi } from "vitest";

async function siteFor(name: string | undefined) {
  vi.resetModules();
  vi.stubEnv("FOR_SITE", name);
  return (await import("./site.ts")).site;
}
afterEach(() => {
  vi.unstubAllEnvs();
});

test.each([
  // Never another file here: that of dev has the lists of HMOs that have not agreed.
  ["live", "admin/data/live-listings.json", ["--remote", "--env", ""]],
  ["dev", "admin/data/listings.json", ["--remote", "--env", "dev"]],
  ["local", "data/sample-listings.json", ["--local"]],
])("%s has the listings of %s, and its own database", async (name, listings, database) => {
  expect(await siteFor(name)).toMatchObject({ name, listings, database });
});

test("without a name it is the local site, and a wrong name stops", async () => {
  expect(await siteFor(undefined)).toMatchObject({ name: "local" });
  await expect(siteFor("tarcare.com")).rejects.toThrow("live, dev, local");
});

test("only the sites that people visit have a Turnstile widget", async () => {
  for (const name of ["live", "dev"]) expect((await siteFor(name)).siteKey).toMatch(/^0x4/);
  expect((await siteFor("local")).siteKey).toBeNull();
});
