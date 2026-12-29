// Tells Bing and other search engines which pages of tarcare.com changed. `pnpm deploy:live` runs the
// first two. See "IndexNow" in docs/plan.md.
// Usage: pnpm indexnow before, pnpm indexnow send, or pnpm indexnow dry-run
import { LIVE, preview, remember, send } from "./tell.ts";

const steps = new Map([
  ["before", remember],
  ["send", send],
  ["dry-run", preview],
]);
const step = steps.get(process.argv[2] ?? "");
if (!step) throw new Error(`Say one of these: ${[...steps.keys()].join(", ")}.`);

try {
  console.log(await step(LIVE));
} catch (error) {
  // The deploy is as good without it, so this never fails.
  const { message, cause } = error as Error;
  const why = cause instanceof Error && "code" in cause ? ` (${String(cause.code)})` : "";
  console.log(`IndexNow was not told, and the site is not affected. ${message}${why}`);
}
