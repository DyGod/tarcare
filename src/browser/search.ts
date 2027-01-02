import { numberIn } from "../rules/address.ts";
import type { Point } from "../rules/distance.ts";
import { choiceOf, memberOf, type Hmo } from "../rules/hmos.ts";
import {
  isUnnamed,
  toLast,
  type AskedSpot,
  type Last,
  type Named,
  type Unnamed,
} from "../rules/last.ts";
import { isNearbyAnswer } from "../rules/nearby.ts";
import { isSpotsAnswer, type Spot } from "../rules/spots.ts";
import type { Results } from "../rules/wording.ts";
import { ask, cutOff, faultOf } from "./ask.ts";
import type { Steps } from "./steps.ts";
import { SLOW_MS } from "./waits.ts";

const STILL_LOOKING = "Still looking. Your signal may be slow.";

// The last results, and what they are shown for: null when only the nearest ER is wanted.
export interface Kept {
  why: string;
  last: Last;
  hmo: Hmo | null;
}

// What the person gets.
export type Seen =
  // `isNew` is false when they already wait, and only what for changes.
  | { screen: "wait"; text: string; hmo: Hmo | null; spot: Named | Unnamed; isNew: boolean }
  // Still waiting. `takeLast` stops that and shows the last results, when there are any.
  | { screen: "slow"; text: string; canType: boolean; takeLast: (() => void) | null }
  // `at` is where they are, for the map. It is never saved.
  | { screen: "results"; results: Results; at: Point }
  // `asked` is what they wanted now, which the last results may not be for.
  | { screen: "last"; kept: Kept; asked: { hmo: Hmo | null; spot: AskedSpot } }
  // Trying again only helps when the answer could change. Otherwise another place might.
  | { screen: "problem"; title: string; text: string; next: "again" | "elsewhere" };

interface Wait {
  text: string;
  // What it says once it takes long.
  slow: string;
  canType: boolean;
  isNew: boolean;
}

interface Page {
  steps: Pick<Steps, "now" | "takeName"> & { typeInstead: (why: string) => void };
  // Those of the phone. The tests have their own.
  locate: () => Promise<Point>;
  savedLast: () => Last | null;
  saveLast: (last: Last, chosen: number) => void;
  show: (seen: Seen) => void;
  // Offers the last results on the start too, or takes that back.
  offer: (kept: Kept | null) => void;
}

// Decides what someone gets when they look for a hospital: how long to wait and what to say meanwhile,
// what to do without a signal or a location, and when the last results are of more use. The page only
// shows it.
export function searchIn(page: Page) {
  const { steps } = page;
  // Where each spot is that was chosen or looked up since the page was opened.
  const points = new Map<string, Point>();

  function toNamed({ name, area, slug, shared, lat, lon }: Spot): Exclude<Named, "here"> {
    points.set(slug, { lat, lon });
    return { name, area, slug, ...(shared && { shared }) };
  }

  // Its real name, or why it has none.
  async function lookUp(spot: Exclude<Named, "here"> | Unnamed): Promise<Named | Unnamed> {
    const { slug, others } = spot;
    const answer = await ask("/api/places", { slug }, isSpotsAnswer);
    const [found] = answer.spots;
    const named = found
      ? toNamed(found)
      : {
          typed: isUnnamed(spot) ? spot.typed : spot.name,
          slug,
          status: answer.named ? ("shared" as const) : ("unknown" as const),
        };
    return { ...named, ...(others && { others }) };
  }

  // Someone who wants only the nearest ER gets the one in the last answer, whatever that was for.
  const keptFor = (why: string, last: Last): Kept => ({
    why,
    last,
    hmo: steps.now.er ? null : choiceOf(last.hmo),
  });

  function fail(fault: unknown, hmo: Hmo | null, spot: AskedSpot) {
    const { title, text } = faultOf(fault);
    const last = page.savedLast();
    const kept = last && keptFor(title, last);
    page.offer(kept);
    if (kept) page.show({ screen: "last", kept, asked: { hmo, spot } });
    else page.show({ screen: "problem", title, text, next: "again" });
  }

  // Once `over` is aborted, something else is on the screen, and a late answer is dropped.
  async function look(hmo: Hmo | null, asked: Named | Unnamed, over: AbortSignal) {
    let spot = asked;
    let hasLeft = false;
    const isOver = () => over.aborted || hasLeft;
    // When they chose it. That must come from before the waits.
    const { chosen } = steps.now;

    async function during<T>(wait: Wait, work: () => Promise<T>): Promise<T> {
      const { text, slow, canType, isNew } = wait;
      page.show({ screen: "wait", text, hmo, spot, isNew });
      const timer = setTimeout(() => {
        if (isOver()) return;
        const last = page.savedLast();
        const takeLast =
          last &&
          (() => {
            // The answer may still come, and must not change the screen under a tap.
            hasLeft = true;
            const kept = keptFor("Still waiting", last);
            page.show({ screen: "last", kept, asked: { hmo, spot } });
          });
        page.show({ screen: "slow", text: slow, canType, takeLast });
      }, SLOW_MS);
      try {
        return await work();
      } finally {
        clearTimeout(timer);
      }
    }

    async function findPhone(): Promise<Point | null> {
      try {
        return await during(
          {
            text: "Finding you",
            // The browser may be waiting for a yes or no, and gives no time limit for that.
            slow: "Still finding you. Allow location if your browser asks.",
            canType: true,
            isNew: true,
          },
          page.locate,
        );
      } catch (error) {
        // Without a signal, typing a place would not work either, and the last results are of more use.
        const fault = page.savedLast() && (await cutOff());
        if (isOver()) return null;
        if (fault) fail(fault, hmo, spot);
        else
          steps.typeInstead(
            error instanceof Error && error.cause === "late"
              ? "We could not find you. Type a place instead."
              : "Location is off. Type a place instead.",
          );
        return null;
      }
    }

    try {
      if (spot !== "here" && (isUnnamed(spot) || !points.has(spot.slug))) {
        const unnamed = spot;
        const what = numberIn(spot.slug) === null ? "place" : "hospital";
        const named = await during(
          {
            text: `Finding the ${what}`,
            slow: STILL_LOOKING,
            canType: true,
            isNew: true,
          },
          () => lookUp(unnamed),
        );
        if (isOver() || !steps.takeName(named) || isUnnamed(named)) return;
        spot = named;
      }
      const at = spot === "here" ? await findPhone() : points.get(spot.slug);
      if (!at || isOver() || isUnnamed(spot)) return;

      const from = spot;
      const except = from !== "here" && from.others ? Number(from.slug) : undefined;
      const member = memberOf(hmo);
      const answer = await during(
        {
          text: "Finding hospitals",
          slow: STILL_LOOKING,
          canType: false,
          isNew: from !== "here",
        },
        () =>
          ask("/api/nearby", { ...at, except, ...(member && { hmo: member.id }) }, isNearbyAnswer),
      );
      if (isOver()) return;
      page.offer(null);
      if (!answer.covered) {
        page.show({
          screen: "problem",
          title: "You are outside the Philippines",
          text: "TarCare covers only the Philippines. If your phone is wrong, choose another place.",
          next: "elsewhere",
        });
        return;
      }
      page.saveLast(toLast(hmo?.id ?? null, from, at, answer, new Date()), chosen);
      page.show({ screen: "results", results: { answer, hmo, spot: from, isSaved: false }, at });
    } catch (error) {
      if (!isOver()) fail(error, hmo, spot);
    }
  }

  return {
    look,
    lookUp,
    // Someone chose it from a list, so where it is does not have to be looked up.
    choose: toNamed,
    // For a request elsewhere in the page that failed.
    fail,
    // False when there are none.
    showLast: (): boolean => {
      const last = page.savedLast();
      if (!last) return false;
      const kept = keptFor("No connection", last);
      page.show({ screen: "last", kept, asked: { hmo: kept.hmo, spot: last.spot } });
      return true;
    },
    // The page itself may have come from the phone.
    checkSignal: async () => {
      if (!page.savedLast()) return;
      const fault = await cutOff();
      const last = page.savedLast();
      if (fault && last) page.offer(keptFor(faultOf(fault).title, last));
    },
  };
}
