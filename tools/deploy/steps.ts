import type { SiteName } from "../../src/data/site.ts";

export type Deployed = Exclude<SiteName, "local">;

export interface Step {
  // What pnpm runs, and with which settings.
  words: string[];
  env?: Record<string, string>;
  // The site is as good without it.
  mayFail?: true;
}

const LISTINGS: Record<Deployed, string> = { live: "listings:live", dev: "listings" };
// The empty name is that of tarcare.com. Without it, wrangler takes the one of CLOUDFLARE_ENV.
const ENV: Record<Deployed, string> = { live: "--env=", dev: "--env=dev" };

// Everything that a deploy of a site does, in this order. Wrangler itself runs tools/built/deployable.ts
// before it sends anything, so that a deploy by hand is checked too.
export function stepsOf(site: Deployed): Step[] {
  const tell = (when: string): Step[] =>
    site === "live" ? [{ words: ["indexnow", when], mayFail: true }] : [];
  return [
    { words: ["check"] },
    { words: ["pictures"] },
    // Again each time, so that they are never older than a scrape, an edit or a permission.
    { words: ["--dir", "admin", LISTINGS[site]] },
    { words: ["build:real"], env: { FOR_SITE: site } },
    // Before the database is filled, so that a slow answer never keeps the new database with the old
    // pages.
    ...tell("before"),
    { words: [`db:${site}`] },
    { words: ["exec", "wrangler", "deploy", ENV[site]] },
    ...tell("send"),
  ];
}

export const lineOf = ({ words }: Step) => ["pnpm", ...words].join(" ");

// `run` says whether the step went well. Nothing runs after one that did not, unless it may fail.
export function deploy(site: Deployed, run: (step: Step) => boolean) {
  for (const step of stepsOf(site))
    if (!run(step) && !step.mayFail)
      throw new Error(`Stopped at \`${lineOf(step)}\`, so the site still has its old pages.`);
}
