import { pageOf } from "../src/rules/hospital.ts";
import { isObject } from "../src/rules/nearby.ts";
import {
  ACTION,
  manilaDay,
  NOT_OUR_PLACE,
  readReport,
  SUPPORT,
  type ReportAnswer,
} from "../src/rules/report.ts";

export type ReportEnv = Env & {
  // Set it only together with the site key. See "Turnstile" in docs/plan.md.
  TURNSTILE_SECRET?: string;
};
type Answer = [answer: ReportAnswer, status: 200 | 400 | 403 | 503];

// Nobody fills in the form faster than this.
const FASTEST_MS = 2_000;

// The same words for every check that a robot fails, so that it learns nothing.
const REFUSED: Answer = [
  {
    problems: {
      form: `We could not take this update. Wait a moment, then try again, or write to ${SUPPORT}.`,
    },
  },
  403,
];

// Cloudflare never makes a longer one.
const LONGEST_TOKEN = 2048;

// `comments` is a field that people do not see.
const seemsRobot = ({ comments, took }: Record<string, unknown>) =>
  Boolean(comments) || typeof took !== "number" || took < FASTEST_MS;

async function passesTurnstile(
  secret: string | undefined,
  token: unknown,
  hostname: string,
): Promise<boolean> {
  if (!secret) return true;
  if (typeof token !== "string" || !token || token.length > LONGEST_TOKEN) return false;
  // We leave out the optional IP address.
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret, response: token }),
    signal: AbortSignal.timeout(5_000),
  });
  const answer: unknown = await response.json();
  // Solved on our own form, and not on a page that someone else made with our site key.
  return (
    isObject(answer) &&
    answer.success === true &&
    answer.action === ACTION &&
    answer.hostname === hostname
  );
}

// For everyone together, far more than people send. More would bury the honest ones.
const MOST_A_DAY = 200;
// Looks only at the newest, because the table keeps every report. Their numbers only go up.
const IN_A_DAY = `
  SELECT count(*) FROM (SELECT came FROM reports ORDER BY id DESC LIMIT ${MOST_A_DAY})
  WHERE came > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')`;

// The same report twice in 10 minutes is kept once. A second tap on Send, or a try after a lost
// answer, looks like that. About one place and HMO, 20 reports a day are enough for a person to
// decide on, and more would only bury the others. Senders are thanked all the same: theirs may be
// honest, there is nothing for them to do, and a robot does not learn when to stop.
const IS_WANTED = `
  NOT EXISTS (
    SELECT 1 FROM reports
    WHERE place = ?1 AND hmo = ?2 AND accepted = ?3 AND day = ?4 AND how = ?5 AND link IS ?6
      AND came > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-10 minutes')
  ) AND (
    SELECT count(*) FROM reports
    WHERE place = ?1 AND hmo = ?2 AND came > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')
  ) < 20`;
const KEEP = `
  INSERT INTO reports (place, hmo, accepted, day, how, link)
  SELECT ?1, ?2, ?3, ?4, ?5, ?6
  WHERE ${IS_WANTED} AND (${IN_A_DAY}) < ${MOST_A_DAY}`;

// A sender is told, because their report may be honest and email still works.
const FULL: Answer = [
  {
    problems: {
      form: `We cannot take more updates today. Try again tomorrow, or write to ${SUPPORT}.`,
    },
  },
  503,
];

// Keeps a report for a person to check. Nothing the site shows is read from it.
// `hostname` is the address of ours that it was sent to.
export async function takeReport(sent: unknown, env: ReportEnv, hostname: string): Promise<Answer> {
  const body = isObject(sent) ? sent : {};
  if (seemsRobot(body)) return REFUSED;
  const read = readReport(body, manilaDay(new Date()));
  if ("problems" in read) return [read, 400];
  const { place, hmo, accepted, day, how, link } = read.report;
  // Every place we list has a page, also one that is not on the map yet. The database has only those
  // on the map. The name of the site does not matter here.
  const page = new Request(`https://tarcare.com${pageOf(place)}`, { method: "HEAD" });
  if (!(await env.ASSETS.fetch(page)).ok) return [{ problems: { place: NOT_OUR_PLACE } }, 400];
  if (!(await passesTurnstile(env.TURNSTILE_SECRET, body["cf-turnstile-response"], hostname)))
    return REFUSED;
  const values = [place, hmo, Number(accepted), day, how, link];
  const { meta } = await env.DB.prepare(KEEP)
    .bind(...values)
    .run();
  // Only the limit for everyone together stops a report that is wanted.
  if (!meta.changes) {
    const wanted = await env.DB.prepare(`SELECT ${IS_WANTED} AS wanted`)
      .bind(...values)
      .first("wanted");
    if (wanted) return FULL;
  }
  return [{ sent: true }, 200];
}
