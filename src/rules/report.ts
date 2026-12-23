import { hmoOf } from "./hmos.ts";
import { isDay } from "./listings.ts";
import { isObject } from "./nearby.ts";

/** Where people can write to us. */
export const SUPPORT = "support@tarcare.com";

export const HOW = {
  told: "I was told at the hospital",
  called: "I called the hospital",
  hmo: "My HMO told me",
  saw: "I saw it online or on a sign",
} as const;

/** What a visitor sends. A person checks it before anything on the site changes. */
export interface Report {
  /** The place's number in data/places.json. */
  place: number;
  hmo: string;
  /**
   * False is only a reason to remove our listing. It is never shown or kept as "refused", because a
   * place without a listing is one we do not know about.
   */
  accepted: boolean;
  /** The day the sender heard or saw it, as 2026-12-22. */
  day: string;
  how: keyof typeof HOW;
  /** Written by a stranger. See readLink() for where it may be used. */
  link: string | null;
}

export const FIELDS = ["place", "hmo", "accepted", "day", "how", "link"] as const;
/** What to say beside each field. "form" is about the report as a whole. */
export type Problems = Partial<Record<(typeof FIELDS)[number] | "form", string>>;
export type ReportAnswer = { sent: true } | { problems: Problems };

export const isReportAnswer = (value: unknown): value is ReportAnswer =>
  isObject(value) && (value.sent === true || isObject(value.problems));

export const NOT_OUR_PLACE = "Choose a hospital from our list.";
const LONGEST_LINK = 500;

const MANILA_AHEAD_MS = 8 * 60 * 60_000;
/** Not in the style of Canada, which some browsers of 2023 write as 12/23/2026. No day is then right. */
export const manilaDay = (at: Date) =>
  new Date(at.getTime() + MANILA_AHEAD_MS).toISOString().slice(0, 10);

export function yearBefore(day: string): string {
  const date = new Date(day);
  date.setUTCFullYear(date.getUTCFullYear() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * The link as a browser writes it, or null when it is not one. It can still hold a single quote, so
 * it is only safe in textContent and .href, never inside HTML that is put together as text.
 */
function readLink(typed: string): string | null {
  // People leave out the start when they type a link by hand.
  const whole = /^https?:/i.test(typed) ? typed : `https://${typed}`;
  const url = URL.canParse(whole) ? new URL(whole) : null;
  // The part before an @ can pretend to be another site.
  if (!url?.hostname.includes(".") || url.username || url.password) return null;
  return url.href;
}

/** Checks a report on the phone, to help the sender, and again on the server, to be sure. */
export function readReport(
  sent: unknown,
  today: string,
): { report: Report } | { problems: Problems } {
  const { place, hmo, accepted, day, how, link = "" } = isObject(sent) ? sent : {};
  const problems: Problems = {};
  if (typeof place !== "number" || !Number.isSafeInteger(place) || place < 1)
    problems.place = NOT_OUR_PLACE;
  if (!hmoOf(hmo)) problems.hmo = "Choose an HMO.";
  if (accepted !== "yes" && accepted !== "no") problems.accepted = "Choose yes or no.";
  if (!isDay(day) || day > today || day < yearBefore(today))
    problems.day = "Choose a day in the last year, up to today.";
  if (typeof how !== "string" || !Object.hasOwn(HOW, how)) problems.how = "Choose how you know.";

  const typed = typeof link === "string" ? link.trim() : null;
  const read = typed ? readLink(typed) : null;
  if (typed !== "" && !read)
    problems.link = "This link does not work. Copy it again, or leave this empty.";
  else if (read && read.length > LONGEST_LINK)
    problems.link = "This link is too long. Use a shorter one, or leave this empty.";

  if (Object.keys(problems).length) return { problems };
  // TypeScript cannot see that no problem means every field is right.
  return { report: { place, hmo, accepted: accepted === "yes", day, how, link: read } as Report };
}
