import { expect, test } from "vitest";
import { siteOf } from "./site.ts";

test.each([
  // Never another file here: that of dev has the lists of HMOs that have not agreed.
  ["live", "admin/data/live-listings.json", ["--remote", "--env", ""]],
  ["dev", "admin/data/listings.json", ["--remote", "--env", "dev"]],
  ["local", "data/sample-listings.json", ["--local"]],
])("%s has the listings of %s, and its own database", (name, listings, database) => {
  expect(siteOf(name)).toMatchObject({ name, listings, database });
});

test("without a name it is the local site, and a wrong name stops", () => {
  expect(siteOf(undefined)).toMatchObject({ name: "local" });
  for (const wrong of ["tarcare.com", "toString", ""])
    expect(() => siteOf(wrong), wrong).toThrow("live, dev, local");
});

test("only the sites that people visit have a Turnstile widget", () => {
  for (const name of ["live", "dev"]) expect(siteOf(name).siteKey).toMatch(/^0x4/);
  expect(siteOf("local").siteKey).toBeNull();
});
