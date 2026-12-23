import { appendFileSync, readFileSync } from "node:fs";
import type { AstroIntegration } from "astro";
import { defineConfig } from "astro/config";

const TURNSTILE = "https://challenges.cloudflare.com";

/** Lets the report page, and only that page, use Turnstile when the build has a site key. */
const turnstilePolicy: AstroIntegration = {
  name: "turnstile-policy",
  hooks: {
    "astro:build:done": ({ dir }) => {
      if (!process.env.TURNSTILE_SITE_KEY) return;
      const file = new URL("_headers", dir);
      const [, policy] =
        /^ *(Content-Security-Policy: .*)$/m.exec(readFileSync(file, "utf8")) ?? [];
      if (!policy?.includes("script-src 'self'"))
        throw new Error("There is no policy to add Turnstile to.");
      const wider = `${policy.replace("script-src 'self'", `$& ${TURNSTILE}`)}; frame-src ${TURNSTILE}`;
      appendFileSync(file, `\n/report/*\n  ! Content-Security-Policy\n  ${wider}\n`);
    },
  },
};

export default defineConfig({
  site: "https://tarcare.com",
  // The content security policy allows no inline script or style.
  build: { inlineStylesheets: "never" },
  vite: { build: { assetsInlineLimit: 0 } },
  integrations: [turnstilePolicy],
});
