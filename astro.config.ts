import { createHash } from "node:crypto";
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AstroIntegration } from "astro";
import { defineConfig } from "astro/config";
import { hospitals } from "./src/data/hospitals.ts";
import { pictureOf, PICTURES } from "./src/data/pictures.ts";
import { siteKey } from "./src/data/site.ts";
import { TOWNS, towns } from "./src/data/towns.ts";
import { ER_VERSIONS } from "./src/rules/address.ts";
import { entriesOf, MAIN_HMOS, newestDayOfHmo, pageOfHmo } from "./src/rules/hmo-pages.ts";
import { newestDay, pageOf } from "./src/rules/hospital.ts";
import { pageOfTown } from "./src/rules/town.ts";
import { builtFrom, picturesNow } from "./tools/built/data.ts";
import { filesOf } from "./tools/built/files.ts";
import { BUILT_FROM, type BuiltFrom } from "./tools/built/why-not.ts";

const TURNSTILE = "https://challenges.cloudflare.com";

// Lets the report page, and only that page, use Turnstile when the build has a site key.
const turnstilePolicy: AstroIntegration = {
  name: "turnstile-policy",
  hooks: {
    "astro:build:done": ({ dir }) => {
      if (!siteKey) return;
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

// The pages that open without a signal. Each one adds to what every visitor downloads.
const KEPT = ["/", ER_VERSIONS.en, ER_VERSIONS.tl, "/report/", "/terms/"];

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
      const hash = (...parts: (string | Buffer)[]) =>
        parts
          .reduce((sum, part) => sum.update(part), createHash("sha256"))
          .digest("hex")
          .slice(0, 16);
      const files = new Set<string>();
      // A mark in the page, because Cloudflare may add its own script and change the bytes.
      const pages = KEPT.map((page) => {
        const name = `${page.slice(1)}index.html`;
        const file = new URL(name, dir);
        const html = readFileSync(file, "utf8");
        const mark = hash(html);
        writeFileSync(file, html.replace("</head>", `<meta name="version" content="${mark}">$&`));
        for (const one of filesOf(name, dir)) files.add(one);
        return [page, mark] as const;
      });
      const script = new URL("sw.js", dir);
      const code = readFileSync(script, "utf8");
      const names = [...files];
      const top = {
        VERSION: hash(
          code,
          JSON.stringify(pages),
          // A saved page also keeps the headers it came with, such as the security policy.
          readFileSync(new URL("_headers", dir)),
          ...names.map((name) => readFileSync(new URL(name, dir))),
        ),
        PAGES: Object.fromEntries(pages),
        FILES: names.map((name) => `/${name}`),
      };
      const lines = Object.entries(top).map(
        ([key, value]) => `const ${key} = ${JSON.stringify(value)};\n`,
      );
      writeFileSync(script, lines.join("") + code);
    },
  },
};

const SITE = "https://tarcare.com";

// Lists every page for search engines, straight from the build, so that none is forgotten.
const forSearch: AstroIntegration = {
  name: "for-search",
  hooks: {
    "astro:build:done": ({ dir, pages }) => {
      // Only where we know a day. Google trusts none of them once some are wrong.
      const days = new Map([
        ...hospitals.map(({ id, listings }) => [pageOf(id), newestDay(listings)] as const),
        ...towns.map((town) => {
          const all = town.places.flatMap(({ listings }) => listings);
          return [pageOfTown(town), newestDay(all)] as const;
        }),
        ...MAIN_HMOS.map(
          (hmo) => [pageOfHmo(hmo), newestDayOfHmo(entriesOf(hmo, hospitals))] as const,
        ),
      ]);
      const addresses = pages
        .filter(({ pathname }) => !pathname.startsWith("404"))
        .map(({ pathname }) => {
          const day = days.get(`/${pathname}`);
          return `<url><loc>${new URL(pathname, SITE).href}</loc>${day ? `<lastmod>${day}</lastmod>` : ""}</url>\n`;
        });
      writeFileSync(
        new URL("sitemap.xml", dir),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${addresses.join("")}</urlset>\n`,
      );
      writeFileSync(
        new URL("robots.txt", dir),
        `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`,
      );
    },
  },
};

// Only those that a page shows, and none that is left from another position or look.
const pictures: AstroIntegration = {
  name: "pictures",
  hooks: {
    "astro:build:done": ({ dir }) => {
      const folder = new URL("pictures/", dir);
      mkdirSync(folder);
      for (const hospital of hospitals) {
        const file = pictureOf(hospital);
        if (file) copyFileSync(join(PICTURES, file), new URL(file, folder));
      }
    },
  },
};

// Marks the build with the data in its pages. tools/built/deployable.ts checks that.
const marked: AstroIntegration = {
  name: "marked",
  hooks: {
    "astro:build:done": ({ dir }) => {
      const from: BuiltFrom = {
        ...builtFrom(TOWNS),
        pictures: picturesNow(),
      };
      writeFileSync(new URL(BUILT_FROM, dir), JSON.stringify(from));
    },
  },
};

export default defineConfig({
  site: SITE,
  // The content security policy allows no inline script or style.
  build: { inlineStylesheets: "never" },
  vite: {
    build: {
      assetsInlineLimit: 0,
      // The licence of the map library asks for its notice to stay in the file.
      rolldownOptions: { output: { comments: { legal: true } } },
    },
  },
  integrations: [turnstilePolicy, pictures, offline, forSearch, marked],
});
