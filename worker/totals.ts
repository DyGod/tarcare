import { manilaDay } from "../src/rules/listings.ts";

const ADD = {
  searches: `INSERT INTO searches (day, hmo, town, number) VALUES (?, ?, ?, 1)
    ON CONFLICT DO UPDATE SET number = number + 1`,
  taps: `INSERT INTO taps (day, kind, number) VALUES (?, ?, 1)
    ON CONFLICT DO UPDATE SET number = number + 1`,
};

// Adds 1 to a total of today. Run it after the answer, which never depends on it: when it fails, that 1
// is lost. Without a limit for everyone together, a flood could use up the row writes of the day, and
// then the free plan answers no search either.
export async function addOne(env: Env, to: keyof typeof ADD, ...what: string[]) {
  try {
    const { success } = await env.TOTALS.limit({ key: to });
    if (!success) return;
    await env.DB.prepare(ADD[to])
      .bind(manilaDay(new Date()), ...what)
      .run();
  } catch (error) {
    // The message could say what was counted.
    console.error("Not counted", error instanceof Error ? error.name : "Error");
  }
}
