// Puts the pages and the data of a site online. Only the owner runs it for tarcare.com.
// Usage: pnpm deploy:dev or pnpm deploy:live
import { spawnSync } from "node:child_process";
import { deploy, lineOf } from "./steps.ts";

const [site, ...others] = process.argv.slice(2);
if ((site !== "dev" && site !== "live") || others.length)
  throw new Error("Say which site, dev or live, and nothing else.");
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
