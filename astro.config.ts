import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import type { AstroIntegration } from "astro";
import { defineConfig } from "astro/config";
import { filesOf } from "./tools/built/files.ts";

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

/** The pages that open without a signal. Each one adds to what every visitor downloads. */
const KEPT = ["/", "/report/", "/terms/"];

/** Builds the service worker, and tells it which files to keep. */
const offline: AstroIntegration = {
  name: "offline",
  hooks: {
    "astro:config:setup": ({ updateConfig }) => {
      const id = `src/offline/${process.env.OFFLINE === "off" ? "off" : "on"}.ts`;
      updateConfig({
        vite: {
          plugins: [
            {
              name: "offline",
              apply: "build",
              applyToEnvironment: ({ name }) => name === "client",
              buildStart() {
                this.emitFile({ type: "chunk", id, fileName: "sw.js" });
              },
            },
          ],
        },
      });
    },
    "astro:build:done": ({ dir }) => {
      const pages = KEPT.map((page) => `${page.slice(1)}index.html`);
      const files = [...new Set(pages.flatMap((page) => filesOf(page, dir)))];
      const script = new URL("sw.js", dir);
      const code = readFileSync(script, "utf8");
      const version = createHash("sha256").update(code);
      for (const file of [...pages, ...files]) version.update(readFileSync(new URL(file, dir)));
      const list = [...KEPT, ...files.map((file) => `/${file}`)];
      writeFileSync(
        script,
        `const VERSION = "${version.digest("hex").slice(0, 16)}", FILES = ${JSON.stringify(list)};\n${code}`,
      );
    },
  },
};

export default defineConfig({
  site: "https://tarcare.com",
  // The content security policy allows no inline script or style.
  build: { inlineStylesheets: "never" },
  vite: { build: { assetsInlineLimit: 0 } },
  integrations: [turnstilePolicy, offline],
});
