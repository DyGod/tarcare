import { manilaDay } from "../src/rules/listings.ts";

const STEP = `INSERT INTO report_steps (day, step, number) VALUES (?, ?, 1)
  ON CONFLICT DO UPDATE SET number = number + 1`;
const ADD = {
  searches: `INSERT INTO searches (day, hmo, town, found, number) VALUES (?, ?, ?, ?, 1)
    ON CONFLICT DO UPDATE SET number = number + 1`,
  taps: `INSERT INTO taps (day, kind, page, number) VALUES (?, ?, ?, 1)
    ON CONFLICT DO UPDATE SET number = number + 1`,
  opened: STEP,
  sent: STEP,
  refused: STEP,
};
export type Counted = keyof typeof ADD;
const IS_STEP = new Set<Counted>(["opened", "sent", "refused"]);

// Adds 1 to a total of today. Run it after the answer, which never depends on it: when it fails, that 1
// is lost. `what` is a function so that working it out is also after the answer, and also cannot break
// it. Without a limit for everyone together, a flood could write without end, and each row counts for
// the plan of the database. Each kind has its own count, so that one cannot use up another.
export async function addOne(env: Env, to: Counted, what: () => string[] = () => []) {
  try {
    const { success } = await env.TOTALS.limit({ key: to });
    if (!success) {
      // Only which kind, a fixed line, so that the log says nothing about what was counted.
      console.warn(`Not counted: the limit for ${to} is full`);
      return;
    }
    await env.DB.prepare(ADD[to])
      .bind(manilaDay(new Date()), ...(IS_STEP.has(to) ? [to] : what()))
      .run();
  } catch (error) {
    // The message could say what was counted.
    console.error("Not counted", error instanceof Error ? error.name : "Error");
  }
}
