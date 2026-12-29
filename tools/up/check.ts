// Fails when tarcare.com, or the site that is named, is down. GitHub runs it on a schedule, in
// .github/workflows/up.yml. By hand: `node tools/up/check.ts https://dev.tarcare.com`, which fails,
// because search engines must leave dev out.
import { setTimeout as wait } from "node:timers/promises";
import { faultsOf } from "./faults.ts";

const [site = "https://tarcare.com"] = process.argv.slice(2);
// A short fault of the network is over by the last try, and then nobody gets an email.
const TRIES = 4;

let faults = await faultsOf(site);
for (let tried = 1; faults.length && tried < TRIES; tried += 1) {
  console.warn(`Try ${tried} of ${TRIES}:\n${faults.join("\n")}`);
  await wait(30_000);
  faults = await faultsOf(site);
}
if (faults.length) {
  console.error(`${site} is not right:\n${faults.join("\n")}`);
  process.exitCode = 1;
} else console.log(`${site} is up.`);
