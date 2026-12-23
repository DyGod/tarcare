import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://tarcare.com",
  // The content security policy allows no inline script or style.
  build: { inlineStylesheets: "never" },
  vite: { build: { assetsInlineLimit: 0 } },
});
