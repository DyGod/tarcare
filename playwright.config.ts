import { defineConfig } from "@playwright/test";

const url = "http://localhost:8788";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: true,
  use: { baseURL: url, trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { viewport: { width: 360, height: 740 }, hasTouch: true } },
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    // These lean on the browser more than the rest of the site, and every iPhone has this one.
    {
      name: "iphone",
      testMatch: [
        "enter.spec.ts",
        "map.spec.ts",
        "addresses.spec.ts",
        "hospital-link.spec.ts",
        "hospital-pages.spec.ts",
        "taps.spec.ts",
        "town-pages.spec.ts",
      ],
      use: {
        browserName: "webkit",
        viewport: { width: 390, height: 664 },
        hasTouch: true,
      },
    },
  ],
  // The built site and the real API, on a local database.
  webServer: {
    command: "pnpm build:made-up && pnpm db:local && pnpm exec wrangler dev --port 8788",
    url,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
