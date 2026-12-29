import { ER, hashOf, HOME, numberIn, readAddress, sayingOf } from "../rules/address.ts";
import { choiceOf } from "../rules/hmos.ts";
import { isNamed, isUnnamed, statusOf, type Named, type Unnamed } from "../rules/last.ts";
import { isObject } from "../rules/nearby.ts";

// Where the person is in the page, and their two answers. It is kept in the browser's history, so Back
// and refresh work even when nothing can be saved. For results, the address says the same. Neither
// ever holds a position, because the browser keeps both after the tab is closed. A position from the
// phone is only "here", so a refresh asks for it again. That of a spot is looked up again.
export interface Step {
  // Both sheets open over the start. "last" shows the last results when there is no signal.
  step: "start" | "hmo" | "spot" | "near" | "last";
  hmo: string | null;
  // The HMO is what a link says, and not a choice of the person. Null is then one we do not know.
  linked: boolean;
  spot: Named | Unnamed | null;
  // They want only the nearest ER, so no HMO is asked for. The path of the address says it.
  er: boolean;
  // The sheet was opened from its own field on the start. The answer then only fills that in, and they
  // go on with "Show hospitals".
  fills: boolean;
  // Why a place must be typed.
  why: string;
  // When they chose it. See saveLast(). The map over the same results keeps it.
  chosen: number;
  // On any other step than the results, the map opens as soon as there are some.
  map: boolean;
  // The number of the hospital that is chosen on the map.
  choice: number | null;
}

interface Page {
  // The path of the first screen in this page.
  own: string;
  // Those of the browser. The tests have their own.
  history: Pick<History, "state" | "scrollRestoration" | "pushState" | "replaceState" | "go">;
  location: Pick<Location, "pathname" | "hash" | "search" | "reload">;
  savedHmo: () => string | null;
  isLocationAllowed: () => Promise<boolean>;
  // The real name of a spot, or why it has none.
  lookUp: (spot: Unnamed) => Promise<Named | Unnamed>;
  // Shows the step they are at. `over` is aborted when another one takes its place, so that a late answer
  // to this one is dropped.
  show: (over: AbortSignal, isBack: boolean) => void;
  // Opens or closes the map over the results on the screen. False when there are none.
  showMap: (isOpen: boolean, choice: number | null) => boolean;
  // An answer on the start changed, and nothing else.
  refill: () => void;
  // They have just come, and nothing is looked for yet.
  checkSignal: () => void;
}

type How = "pushState" | "replaceState";

function spotIn(near: string | null, others: boolean): Step["spot"] {
  if (near === null || near === "here") return near;
  if (!near) return { typed: "", slug: near, status: "unknown" };
  if (numberIn(near) === null) return { typed: sayingOf(near), slug: near };
  if (others) return { typed: "the hospital you came from", slug: near, others };
  return { typed: "the hospital in this link", slug: near };
}

// Takes what the person does, and says what to show. Everything about Back, Forward, refresh and the
// address is in here: a caller never writes to the history.
export function stepsIn(page: Page) {
  const { own, history, location } = page;
  // Where the nearest ER shows. The page for it is there in two languages, and each keeps its own path.
  const erPath = own === HOME.path ? ER.path : own;
  const isElsewhere = () => location.pathname !== own;

  let now: Step = {
    step: "start",
    hmo: null,
    linked: false,
    spot: null,
    er: own !== HOME.path,
    fills: false,
    why: "",
    chosen: 0,
    map: false,
    choice: null,
  };
  let current = new AbortController();

  function addressOf({ step, hmo, spot, er, map, choice }: Step) {
    const path = er ? erPath : HOME.path;
    if (step !== "near" || !spot) return path;
    const near = spot === "here" ? spot : spot.slug;
    const others = spot !== "here" && spot.others === true;
    return path + hashOf({ hmo: er ? null : hmo, near, others, map, at: map ? choice : null });
  }

  function mark(change: Partial<Step>, how: How) {
    now = { ...now, ...change };
    history[how](now, "", addressOf(now));
  }

  function readStep(state: unknown): Step | null {
    if (!isObject(state)) return null;
    const { step, why, chosen } = state;
    // Not "last", because a refresh first finds out if there is still no signal.
    if (step !== "start" && step !== "hmo" && step !== "spot" && step !== "near") return null;
    const linked = state.linked === true;
    const hmo = choiceOf(state.hmo)?.id ?? (linked ? null : page.savedHmo());
    return {
      step,
      hmo,
      linked,
      spot: isNamed(state.spot) || isUnnamed(state.spot) ? state.spot : null,
      er: state.er === true,
      fills: state.fills === true,
      why: typeof why === "string" ? why : "",
      chosen: typeof chosen === "number" ? chosen : 0,
      map: state.map === true,
      choice: typeof state.choice === "number" ? state.choice : null,
    };
  }

  function show(isBack = false) {
    current.abort();
    current = new AbortController();
    page.show(current.signal, isBack);
  }

  // What a new choice does not take over. A map that a link asks for stays wanted until it has opened.
  const afresh = () => ({
    fills: false,
    why: "",
    chosen: Date.now(),
    ...(now.step === "near" && { map: false, choice: null }),
  });

  function go(change: Partial<Step>, how: How) {
    mark({ ...afresh(), ...change }, how);
    show();
  }

  // The map is a step over the results, so that Back closes it.
  const isOnMap = () => now.step === "near" && now.map;
  function markMap(choice: number | null) {
    // Closing the map keeps the place in the list, and the browser would move it.
    history.scrollRestoration = "manual";
    mark({ map: true, choice }, "pushState");
  }

  const back = () => {
    history.go(-1);
  };

  // Takes an answer, and goes to the first question that is still open, or to the results.
  function goOn(change: Partial<Step>, how: How) {
    now = { ...now, ...change };
    const { map, choice, fills } = now;
    const step = !now.hmo && !now.er ? "hmo" : !now.spot || statusOf(now.spot) ? "spot" : "near";
    if (fills && step === "near") {
      // The start is the step before the sheet. Forward opens the sheet again, with the new answer.
      mark({}, "replaceState");
      back();
      return;
    }
    if (step !== "near" || !map) {
      go({ step, fills }, how);
      return;
    }
    mark({ ...afresh(), step, map: false, choice: null }, how);
    markMap(choice);
    show();
  }

  let onBack: (() => void) | null = null;

  // For what takes the place of the results. The map is a step over them, and goes with them.
  function instead(act: () => void) {
    if (!isOnMap()) {
      act();
      return;
    }
    onBack = act;
    back();
  }

  // For when the current screen is of no more use. Back then leads to the start.
  function typeInstead(why = "", spot: Step["spot"] = null) {
    instead(() => {
      go({ step: "spot", spot, why }, "replaceState");
    });
  }

  // Before there is an HMO to search for, a link can already have a place that we do not know. The
  // results look for it themselves.
  async function nameSpot() {
    const isWaiting = () => now.step !== "near" && now.step !== "last";
    const { spot } = now;
    if (!isWaiting() || !isUnnamed(spot) || spot.status) return;
    let named: Named | Unnamed;
    try {
      named = await page.lookUp(spot);
    } catch {
      // The search looks for it again, and says what is wrong.
      return;
    }
    if (now.spot !== spot || !isWaiting()) return;
    mark({ spot: named }, "replaceState");
    page.refill();
  }

  // Someone opens one of our addresses, or changes it by hand. The start always comes first, so that Back
  // leads there. When it is what they come from, it is there already.
  function visit(how: How) {
    const link = readAddress(location.hash || location.search);
    const er = own !== HOME.path;
    const linked = link.hmo !== null && !er;
    const hmo = linked ? (choiceOf(link.hmo)?.id ?? null) : page.savedHmo();
    const spot = spotIn(link.near, link.others);
    go({ step: "start", hmo, linked, er, spot, map: link.map, choice: link.at }, "replaceState");
    const isKnown = hmo !== null || !linked;
    // A returning visitor finds the start filled in. The page of the nearest ER asks for nothing more.
    const next = spot ?? (er || (hmo && !linked) ? "here" : null);
    void goFurther(isKnown ? next : null, how);
  }

  async function goFurther(next: Step["spot"], how: How) {
    const mine = now;
    // A link never makes the browser ask for the location. A tap does.
    if (!next || (next === "here" && !(await page.isLocationAllowed()))) {
      void nameSpot();
      page.checkSignal();
      return;
    }
    // By now the person may have tapped something themselves.
    if (now !== mine) return;
    if (now.er || now.spot) {
      goOn({ spot: next }, how);
      void nameSpot();
      return;
    }
    mark({ spot: next }, "replaceState");
    page.refill();
    page.checkSignal();
  }

  return {
    get now(): Readonly<Step> {
      return now;
    },

    // A refresh, and Back from another page, open the step they were at. It throws when the first screen
    // cannot show, so that the page does not say it has started.
    open: (isNewVisit: boolean) => {
      const step = isNewVisit ? null : readStep(history.state);
      if (!step) {
        visit("pushState");
        return;
      }
      go(step, "replaceState");
      void nameSpot();
      page.checkSignal();
    },

    popped: () => {
      // Back to an earlier visit of the same path, Safari leaves the state out of the event.
      const state: unknown = history.state;
      if (onBack) {
        onBack();
        onBack = null;
        return;
      }
      // Someone changed the address by hand, or chose a city. Each step of ours has a state.
      if (state === null) {
        if (isElsewhere()) location.reload();
        else visit(now.step === "start" ? "replaceState" : "pushState");
        return;
      }
      const step = readStep(state);
      // Only the map opens or closes over the same results, so nothing is asked again.
      if (
        step?.step === "near" &&
        step.chosen === now.chosen &&
        page.showMap(step.map, step.choice)
      ) {
        // This step may not have the name of the spot yet, which was looked up in the other one.
        mark({ map: step.map, choice: step.choice }, "replaceState");
        return;
      }
      if (step && step.step !== "start") now = step;
      else {
        // The start shows the newest answers, not the ones it was left with. Only looking for an ER
        // from here does not replace a place that was typed before.
        const typed = now.er && (now.spot === null || now.spot === "here") ? step?.spot : null;
        mark(
          {
            ...afresh(),
            step: "start",
            spot: typed ?? now.spot,
            er: location.pathname !== HOME.path,
          },
          "replaceState",
        );
      }
      if (now.step !== "near" && isElsewhere()) {
        // Until it is there, a late answer must not change this step.
        current.abort();
        location.reload();
        return;
      }
      show(true);
      void nameSpot();
    },

    // The fields on the start.
    askHmo: () => {
      go({ step: "hmo", fills: true }, "pushState");
    },
    askSpot: () => {
      // The page of the nearest ER asks for nothing else, so there it goes on by itself.
      go({ step: "spot", fills: !now.er }, "pushState");
    },
    search: () => {
      goOn({}, "pushState");
    },
    // Always from where they are now, because a place typed earlier may be far away.
    findEr: () => {
      goOn({ spot: "here", er: true }, "pushState");
    },
    showLast: () => {
      go({ step: "last" }, "pushState");
    },

    // The sheet's own step gives way, so Back from the list does not open it again.
    chooseHmo: (hmo: string) => {
      goOn({ hmo, linked: false }, "replaceState");
    },
    chooseSpot: (spot: Named) => {
      goOn({ spot }, "replaceState");
    },
    // The rest of a link still counts.
    useSavedHmo: () => {
      instead(() => {
        const change = { hmo: page.savedHmo(), linked: false };
        if (now.step === "start") go(change, "replaceState");
        else goOn(change, "replaceState");
      });
    },

    // Takes what lookUp() said during a search. Without a name they must type another place, and it is false.
    takeName: (named: Named | Unnamed): boolean => {
      if (statusOf(named)) {
        typeInstead("", named);
        return false;
      }
      mark({ spot: named }, "replaceState");
      return true;
    },
    typeInstead,
    tryAgain: () => {
      if (now.step === "last") goOn({}, "replaceState");
      else show();
    },
    // The answer that may still come is no longer wanted, so that the screen does not change under a tap.
    drop: () => {
      current.abort();
    },

    openMap: () => {
      markMap(null);
      page.showMap(true, null);
    },
    chooseOnMap: (choice: number | null) => {
      mark({ choice }, "replaceState");
    },

    back,
    // From the results to the step before them.
    leaveResults: () => {
      history.go(isOnMap() ? -2 : -1);
    },
  };
}
