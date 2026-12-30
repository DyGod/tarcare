// Puts the pages and the data of a site online. Only the owner runs it for tarcare.com.
// Usage: pnpm deploy:dev or pnpm deploy:live
import { spawnSync } from "node:child_process";
import { deploy, lineOf } from "./steps.ts";

const site = process.argv[2];
if (site !== "dev" && site !== "live") throw new Error("Say which site: dev or live.");
try {
  deploy(site, (step) => {
    console.log(`\n> ${lineOf(step)}`);
    const { status, error } = spawnSync("pnpm", step.words, {
      stdio: "inherit",
      env: { ...process.env, ...step.env },
    });
    if (error) throw error;
    return status === 0;
  });
} catch (error) {
  console.error(`\n${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
