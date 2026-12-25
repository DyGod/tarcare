import type { Point } from "../rules/distance.ts";
import { formatAbout, formatKm } from "../rules/distance.ts";
import { hmoOf, type Hmo } from "../rules/hmos.ts";
import {
  formatSaved,
  isAnswerTo,
  toLast,
  type AskedSpot,
  type Last,
  type Named,
} from "../rules/last.ts";
import { directionsTo, linkedIn, pageOf } from "../rules/hospital.ts";
import { formatDay } from "../rules/listings.ts";
import {
  isMatch,
  isNearbyAnswer,
  isObject,
  isPinned,
  kindLabel,
  REACH_KM,
  type FoundNearby,
  type NearbyPlace,
} from "../rules/nearby.ts";
import { pinsFor } from "../rules/pins.ts";
import { isSpot, type Spot } from "../rules/spots.ts";
import { CAME_FROM, linkedHospital } from "./linked.ts";
import { closeMap, openMap, prepareMap, type Choice, type Wanted } from "./map.ts";
import {
  ask,
  cutOff,
  faultOf,
  find,
  GIVE_UP_MS,
  isNewVisit,
  keepClear,
  settle,
  SLOW_MS,
  started,
} from "./page.ts";
import { passDraft, savedHmo, savedLast, saveHmo, saveLast } from "./saved.ts";
import { closePlaces, openPlaces, preparePlaces } from "./where.ts";
import { closeHmos, openHmos, prepareHmos } from "./which.ts";

/**
 * Where the person is in the page, and their two answers. It is kept in the browser's history and
 * never in the address, so Back and refresh work even when nothing can be saved. A position from the
 * phone is only "here", so a refresh asks for it again.
 */
interface Step {
  /** Both sheets open over the start. "last" shows the last results when there is no signal. */
  step: "start" | "hmo" | "spot" | "near" | "last";
  hmo: string | null;
  /** A number is the hospital whose page they came from, until we have read where it is. */
  spot: Spot | "here" | number | null;
  /** They want only the nearest ER, so no HMO is asked for. */
  er: boolean;
  /** Why a place must be typed. */
  why: string;
  /** When they chose it. See saveLast(). The map over the same results keeps it. */
  chosen: number;
  map: boolean;
  /** The hospital they chose on the map. */
  choice: Choice | null;
}
let now: Step = {
  step: "start",
  hmo: savedHmo(),
  spot: null,
  er: false,
  why: "",
  chosen: 0,
  map: false,
  choice: null,
};

function readChoice(choice: unknown): Choice | null {
  if (!isObject(choice) || typeof choice.place !== "number") return null;
  return { place: choice.place, top: typeof choice.top === "number" ? choice.top : null };
}

function readStep(state: unknown): Step | null {
  if (!isObject(state)) return null;
  const { step, why, chosen } = state;
  // Not "last", because a refresh first finds out if there is still no signal.
  if (step !== "start" && step !== "hmo" && step !== "spot" && step !== "near") return null;
  const hmo = hmoOf(state.hmo)?.id ?? savedHmo();
  const spot =
    state.spot === "here" || typeof state.spot === "number" || isSpot(state.spot)
      ? state.spot
      : null;
  return {
    step,
    hmo,
    spot,
    er: state.er === true,
    why: typeof why === "string" ? why : "",
    chosen: typeof chosen === "number" ? chosen : 0,
    map: state.map === true,
    choice: readChoice(state.choice),
  };
}

const screens = {
  start: find("#start", HTMLElement),
  wait: find("#wait", HTMLElement),
  problem: find("#problem", HTMLElement),
  results: find("#results", HTMLElement),
};
const side = find("#side", HTMLElement);
const asked = find("#asked", HTMLButtonElement);
keepClear(find("#stay", HTMLElement), "--stay");
const waitTitle = find("#wait-title", HTMLElement);
const waitMaps = find("#wait-maps", HTMLElement);
const waitLast = find("#wait-last", HTMLButtonElement);
const offer = find("#offer", HTMLElement);
const waitType = find("#wait-type", HTMLElement);
const savedBox = find("#saved", HTMLElement);
const riskBox = find("#risk", HTMLElement);
const closerBox = find("#closer", HTMLElement);
const list = find("#places", HTMLElement);
const resultsTop = find("#results-top", HTMLElement);
const toMap = find("#to-map", HTMLElement);
const placeTemplate = find("#place", HTMLTemplateElement);

/** Without an HMO, only the nearest ER is shown. `last` is there when this is a saved answer. */
interface Shown {
  answer: FoundNearby;
  hmo: Hmo | null;
  spot: Named;
  last: Last | null;
  /** Where they are, for the map. It is only here, and never saved. A saved answer has none. */
  at: Point | null;
}

function show(name: keyof typeof screens, shown: Shown | null = null) {
  for (const [key, screen] of Object.entries(screens)) screen.hidden = key !== name;
  side.hidden = name === "start";
  savedBox.hidden = !shown?.last;
  riskBox.hidden = !shown;
  closerBox.hidden = !shown?.answer.infirmary;
  // These stand before the title, where a screen reader starts.
  const notices = [savedBox, riskBox, closerBox].filter((box) => !box.hidden);
  titleOf(name).setAttribute("aria-describedby", notices.map(({ id }) => `${id}-text`).join(" "));
  // The tarsier explains that nothing matched.
  const isNoMatch = Boolean(shown?.hmo) && !shown?.answer.places.every(isMatch);
  find("main", HTMLElement).classList.toggle("no-match", name === "results" && isNoMatch);
  find("#perch", HTMLElement).hidden = name === "results" && !isNoMatch;
  document.body.classList.toggle("looking", name === "wait");
  scrollTo(0, 0);
  settle();
  focusTitle(name);
}
const titleOf = (name: keyof typeof screens) => find("h2", HTMLElement, screens[name]);
const focusTitle = (name: keyof typeof screens) => {
  titleOf(name).focus({ preventScroll: true });
};

const locate = () =>
  new Promise<Point>((done, fail) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        done({ lat: coords.latitude, lon: coords.longitude });
      },
      // A GeolocationPositionError is not an Error, so its code is kept as the cause.
      ({ code, message }) => {
        fail(new Error(message, { cause: code }));
      },
      { timeout: GIVE_UP_MS, maximumAge: 60_000 },
    );
  });

/** Not every browser can tell. Then the person taps, as on a first visit. */
async function isLocationAllowed() {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state === "granted";
  } catch {
    return false;
  }
}

const drawCard = (within: Element, hmo: Hmo | null) => {
  find("use", SVGUseElement, within).setAttribute("href", `#card-${hmo?.main ? hmo.id : "other"}`);
};

function fillForm() {
  const hmo = hmoOf(now.hmo);
  const fill = (selector: string, answer: string | undefined) => {
    const field = find(selector, HTMLButtonElement);
    field.classList.toggle("filled", answer !== undefined);
    find("b", HTMLElement, field).textContent = answer ?? "Choose";
    return field;
  };
  drawCard(fill("#my-hmo", hmo?.name), hmo);
  const { spot } = now;
  if (typeof spot === "number") fill("#my-place", "The hospital you came from");
  else fill("#my-place", spot === "here" ? "My location" : spot?.name);
}

function fillWays(within: ParentNode, place: NearbyPlace) {
  const directions = find("[data-directions]", HTMLAnchorElement, within);
  directions.href = directionsTo(place);
  directions.ariaLabel = `Directions to ${place.name}`;
  const call = find("[data-call]", HTMLAnchorElement, within);
  call.hidden = !place.phone;
  if (!place.phone) return;
  call.href = `tel:${place.phone.dial}`;
  call.ariaLabel = `Call ${place.name}, ${place.phone.show}`;
}

/** The saved distances are from roughly where they were, so they are not shown as exact. */
const isRough = ({ spot, last }: Shown) => last !== null && spot === "here";
const kmOf = (km: number, shown: Shown) => (isRough(shown) ? formatAbout(km) : formatKm(km));

/** The same, where the number is also in the text. */
function fillAllWays(within: ParentNode, place: NearbyPlace) {
  fillWays(within, place);
  find("[data-phone]", HTMLElement, within).textContent = place.phone?.show ?? "";
  find("[data-no-phone]", HTMLElement, within).hidden = Boolean(place.phone);
}

function rowFor(place: NearbyPlace, shown: Shown) {
  const { hmo, answer } = shown;
  const row = document.importNode(placeTemplate.content, true);
  find("h3", HTMLElement, row).textContent = place.name;
  const page = find("[data-page]", HTMLAnchorElement, row);
  page.href = pageOf(place.id);
  page.ariaLabel = `Details of ${place.name}`;
  find("[data-er]", HTMLElement, row).hidden = place.id !== answer.er.id;
  find("[data-km]", HTMLElement, row).textContent = kmOf(place.km, shown);
  find("[data-kind]", HTMLElement, row).textContent = kindLabel(place);
  find("[data-town]", HTMLElement, row).textContent = place.town;
  const checked = find("[data-checked]", HTMLElement, row);
  // Without an HMO, nobody could tell what was checked.
  if (hmo && place.checked) checked.textContent = `Checked ${formatDay(place.checked, new Date())}`;
  const report = find("[data-report]", HTMLAnchorElement, row);
  report.ariaLabel = `Report a change at ${place.name}`;
  report.addEventListener("click", (event) => {
    // A new tab cannot read it, so it would wait here for the next form.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const { id, name, town: area } = place;
    passDraft({ hospital: { place: id, name, area }, fields: hmo ? { hmo: hmo.id } : {} });
  });
  fillAllWays(row, place);
  return row;
}

/** The map of the results on screen, if there can be one. */
let mapped: Wanted | null = null;
const youAt = (spot: Named) => (spot === "here" ? "You" : spot.name);

const nameAndKm = ({ name, km }: NearbyPlace, shown: Shown) =>
  `${name}, ${kmOf(km, shown)}${isRough(shown) ? " from where you were" : ""}`;

/** They may be somewhere else by now, so an old answer is never "near you". */
function nearOf(spot: AskedSpot, last: Last | null = null) {
  if (spot === "here") return last ? "where you were" : "you";
  return "typed" in spot ? spot.typed : spot.name;
}
/** So that nobody thinks we mean the hospital they came from. */
const otherThan = (spot: Named) => (spot !== "here" && spot.others ? "other " : "");
const nameOf = (hmo: Hmo | null, near: string) => `${hmo?.name ?? "Nearest ER"} near ${near}`;

function fillAsked(hmo: Hmo | null, near: string) {
  drawCard(asked, hmo);
  find("svg", SVGElement, asked).toggleAttribute("hidden", !hmo);
  find("#asked-hmo", HTMLElement).textContent = hmo?.name ?? "Nearest ER";
  find("#asked-near", HTMLElement).textContent = `near ${near}`;
}

/** Fills what stands beside the list: the nearest ER, and a closer infirmary when the ER is far. */
function fillNotices(shown: Shown, places: NearbyPlace[]) {
  const { er, infirmary } = shown.answer;
  const pinned = isPinned(er, places);
  fillWays(riskBox, er);
  find(".small-ways", HTMLElement, riskBox).hidden = !pinned;
  find("[data-phone]", HTMLElement, riskBox).textContent = (pinned && er.phone?.show) || "";
  // On its own, the ER comes straight after the advice, so its name is not said twice.
  find("[data-near]", HTMLElement, riskBox).textContent = shown.hmo
    ? `${nameAndKm(er, shown)}${pinned ? "" : ", marked ER in the list"}.`
    : "";
  if (shown.hmo) savedBox.after(closerBox);
  else list.after(closerBox);
  if (!infirmary) return;
  fillAllWays(closerBox, infirmary);
  find("[data-near]", HTMLElement, closerBox).textContent = nameAndKm(infirmary, shown);
}

function titleFor({ hmo, spot, last }: Shown, isUnlisted: boolean) {
  const near = nearOf(spot, last);
  if (hmo && isUnlisted)
    return `No ${otherThan(spot)}${hmo.name} hospital confirmed near ${near}${last ? "" : " yet"}`;
  // A saved answer may be for something else than what was asked now, so it says what it is for.
  return last ? nameOf(hmo, near) : `Near ${near}`;
}

function noteFor(shown: Shown, isUnlisted: boolean) {
  const { spot } = shown;
  const old = isRough(shown) ? "Distances are from where you were then." : "";
  if (isUnlisted) return `These are the nearest. Call and ask before you go. ${old}`.trim();
  return spot === "here" ? old : spot.area;
}

function showAnswer(shown: Shown) {
  const { answer, hmo, spot, last, at } = shown;
  if (hmo && !answer.places.length) {
    fillNotices(shown, []);
    showProblem(
      `Nothing within ${REACH_KM} km`,
      `We have no ${otherThan(spot)}hospital on our list near ${nearOf(spot, last)}. The nearest ER is ${kmOf(answer.er.km, shown)} away in a straight line. Some hospitals are still missing from our list.`,
      "elsewhere",
      shown,
    );
    return;
  }
  const places = hmo ? answer.places : [answer.er];
  const isUnlisted = Boolean(hmo) && !places.every(isMatch);
  find("#results-title", HTMLElement).textContent = titleFor(shown, isUnlisted);
  const note = find("#results-note", HTMLElement);
  note.textContent = noteFor(shown, isUnlisted);
  note.hidden = !note.textContent;
  resultsTop.classList.toggle("unseen", !hmo && !last);
  find("#about-hmo", HTMLElement).hidden = !hmo;
  find("#more-may", HTMLElement).hidden = isUnlisted;
  fillNotices(shown, places);
  screens.results.classList.toggle("er", !hmo);
  list.replaceChildren(...places.map((place) => rowFor(place, shown)));
  // Saved results show when the signal is gone or bad, and the map needs a good one.
  mapped = at && {
    at,
    you: youAt(spot),
    pins: pinsFor(places, answer),
    card: (place) => rowFor(place, shown),
  };
  toMap.hidden = !mapped;
  if (hmo) resultsTop.append(toMap);
  else list.after(toMap);
  show("results", shown);
  if (now.map && mapped) openMap(mapped, now.choice);
}

/** Trying again only helps when the answer could change. Otherwise another place might. */
function showProblem(
  title: string,
  text: string,
  next: "again" | "elsewhere",
  shown: Shown | null = null,
) {
  find("#problem-title", HTMLElement).textContent = title;
  find("#problem-text", HTMLElement).textContent = text;
  find("#again", HTMLElement).hidden = next !== "again";
  find("#problem-maps", HTMLElement).classList.toggle("solid", next === "elsewhere");
  find("#elsewhere", HTMLElement).hidden = next !== "elsewhere";
  show("problem", shown);
}

/** Offers the last results on the start too, and says why. Without a reason it takes that back. */
function offerLast(why: string | null) {
  const last = savedLast();
  offer.hidden = !last || !why;
  if (!last || !why) return;
  find("[data-why]", HTMLElement, offer).textContent = `${why}.`;
  find("[data-what]", HTMLElement, offer).textContent =
    `${nameOf(hmoOf(last.hmo), nearOf(last.spot, last))}, ${formatSaved(last.at, new Date())}.`;
}

/** `asked` is what they wanted now. The answer may be for something else, and then says so. */
function showLast(why: string, last: Last, asked: { hmo: Hmo | null; spot: AskedSpot }) {
  find("#saved-why", HTMLElement).textContent = `${why}.`;
  find("#saved-at", HTMLElement).textContent = `Saved ${formatSaved(last.at, new Date())}.`;
  const other = find("#saved-other", HTMLElement);
  other.hidden = isAnswerTo(last, asked.hmo?.id ?? null, asked.spot);
  other.textContent = `You asked for ${asked.hmo?.name ?? "the nearest ER"} near ${nearOf(asked.spot)}. Nothing is saved for that.`;
  // Someone who wants only the nearest ER gets the one in the last answer, whatever that was for.
  const hmo = asked.hmo && hmoOf(last.hmo);
  fillAsked(hmo, nearOf(last.spot, last));
  showAnswer({ answer: last.answer, hmo, spot: last.spot, last, at: null });
}

function showFault(fault: unknown, hmo: Hmo | null, spot: AskedSpot) {
  const { title, text } = faultOf(fault);
  const last = savedLast();
  offerLast(title);
  if (last) showLast(title, last, { hmo, spot });
  else showProblem(title, text, "again");
}

/** Goes up with every new search or step, so a late answer to an old one is dropped. */
let latest = 0;

async function search(hmo: Hmo | null, spot: Spot | "here" | number) {
  const mine = ++latest;
  const stale = () => mine !== latest;
  const { chosen } = now;
  const asked = typeof spot === "number" ? { typed: CAME_FROM } : spot;
  /** Says what is happening, and offers another way when it takes long. */
  const wait = (text: string, slowText: string, canType: boolean) => {
    waitTitle.textContent = text;
    waitMaps.hidden = waitType.hidden = waitLast.hidden = true;
    return setTimeout(() => {
      if (stale()) return;
      waitTitle.textContent = slowText;
      waitMaps.hidden = false;
      waitType.hidden = !canType;
      const last = savedLast();
      waitLast.hidden = !last;
      waitType.classList.toggle("solid", !last);
      waitLast.onclick = () => {
        // The answer that may still come is dropped, so that the list does not change under a tap.
        latest += 1;
        if (last) showLast("Still waiting", last, { hmo, spot: asked });
      };
    }, SLOW_MS);
  };
  fillAsked(hmo, asked === "here" ? "my location" : nearOf(asked));

  if (typeof spot === "number") {
    const slow = wait("Finding the hospital", "Still looking. Your signal may be slow.", true);
    show("wait");
    try {
      const linked = await linkedHospital(spot);
      if (stale()) return;
      if (isSpot(linked)) {
        now.spot = { ...linked, others: true };
        history.replaceState(now, "");
        void search(hmo, now.spot);
      } else typeInstead("We do not know where that hospital is. Type a place instead.");
    } catch (error) {
      if (!stale()) showFault(error, hmo, asked);
    } finally {
      clearTimeout(slow);
    }
    return;
  }

  let at: Point;
  if (spot !== "here") at = { lat: spot.lat, lon: spot.lon };
  else {
    // The browser may be waiting for a yes or no, and gives no time limit for that.
    const slow = wait(
      "Finding you",
      "Still finding you. Allow location if your browser asks.",
      true,
    );
    show("wait");
    try {
      at = await locate();
    } catch (error) {
      // Without a signal, typing a place would not work either, and the last results are of more use.
      const fault = savedLast() && (await cutOff());
      if (stale()) return;
      if (fault) {
        showFault(fault, hmo, spot);
        return;
      }
      const slowPhone = error instanceof Error && error.cause === GeolocationPositionError.TIMEOUT;
      typeInstead(
        slowPhone
          ? "We could not find you. Type a place instead."
          : "Location is off. Type a place instead.",
      );
      return;
    } finally {
      clearTimeout(slow);
    }
    if (stale()) return;
  }

  const slow = wait("Finding hospitals", "Still looking. Your signal may be slow.", false);
  if (spot !== "here") show("wait");
  try {
    const except = spot !== "here" && spot.others ? spot.place : undefined;
    const wanted = { ...at, except, ...(hmo && { hmo: hmo.id }) };
    const answer = await ask("/api/nearby", wanted, isNearbyAnswer);
    if (stale()) return;
    offerLast(null);
    if (answer.covered) {
      saveLast(toLast(hmo?.id ?? null, spot, at, answer, new Date()), chosen);
      showAnswer({ answer, hmo, spot, last: null, at });
    } else
      showProblem(
        "We are not there yet",
        "TarCare does not cover this area yet. It covers Luzon, Cebu and Davao.",
        "elsewhere",
      );
  } catch (error) {
    if (stale()) return;
    showFault(error, hmo, spot);
  } finally {
    clearTimeout(slow);
  }
}

/** What they typed before they went to the last results, to try again with. */
let typed = "";

/** Shows the step the person is on. */
function follow() {
  closeHmos();
  closePlaces();
  closeMap();
  const hmo = hmoOf(now.hmo);
  if (now.step === "near" && (hmo || now.er) && now.spot) {
    void search(now.er ? null : hmo, now.spot);
    return;
  }
  latest += 1;
  const last = now.step === "last" ? savedLast() : null;
  if (last) {
    showLast("No connection", last, { hmo: hmoOf(last.hmo), spot: last.spot });
    return;
  }
  fillForm();
  if (screens.start.hidden) show("start");
  if (now.step === "hmo") openHmos();
  if (now.step === "spot") openPlaces(now.why, typed);
  typed = "";
}

function go(change: Partial<Step>, how: "pushState" | "replaceState") {
  now = { ...now, why: "", map: false, choice: null, chosen: Date.now(), ...change };
  history[how](now, "");
  follow();
}

/** Asks for whatever is still missing, then shows the hospitals or the nearest ER. */
function goOn(how: "pushState" | "replaceState") {
  go({ step: !now.hmo && !now.er ? "hmo" : !now.spot ? "spot" : "near" }, how);
}

/** What to do once the browser is one step back. */
let onBack: (() => void) | null = null;

/** For when the current screen is of no more use. Back then leads to the start. */
function typeInstead(why = "") {
  const type = () => {
    go({ step: "spot", spot: null, why }, "replaceState");
  };
  if (!now.map) {
    type();
    return;
  }
  // After a refresh, the map is a step over results that are of no more use either.
  onBack = type;
  history.back();
}

function onClick(selector: string, act: () => void) {
  find(selector, HTMLButtonElement).addEventListener("click", () => {
    act();
  });
}
const back = () => {
  history.back();
};
onClick("#my-hmo", () => {
  go({ step: "hmo" }, "pushState");
});
onClick("#my-place", () => {
  go({ step: "spot" }, "pushState");
});
// Always from where they are now, because a place typed earlier may be far away.
onClick("#er-now", () => {
  go({ step: "near", spot: "here", er: true }, "pushState");
});
onClick("#go", () => {
  goOn("pushState");
});
onClick("#asked", () => {
  // The map is a step of its own.
  history.go(now.map ? -2 : -1);
});
prepareMap({
  open: () => {
    if (!mapped) return;
    // Closing the map keeps the place in the list, and the browser would move it.
    history.scrollRestoration = "manual";
    now = { ...now, map: true };
    history.pushState(now, "");
    openMap(mapped, null);
  },
  close: back,
  keep: (choice) => {
    now = { ...now, choice };
    history.replaceState(now, "");
  },
});
onClick("#wait-type", () => {
  typeInstead("We have not found you yet. Type a place instead.");
});
onClick("#elsewhere", typeInstead);
onClick("#again", follow);
onClick("#saved-again", () => {
  if (now.step === "last") goOn("replaceState");
  else follow();
});
onClick("#offer-last", () => {
  if (savedLast()) go({ step: "last" }, "pushState");
  else {
    // They were cleared in another tab.
    offerLast(null);
    focusTitle("start");
  }
});
// The sheet's own step gives way, so Back from the list does not open it again.
prepareHmos({
  choose: (hmo) => {
    saveHmo(hmo);
    now.hmo = hmo;
    goOn("replaceState");
  },
  leave: back,
});
const choosePlace = (spot: Spot | "here") => {
  now.spot = spot;
  goOn("replaceState");
};
preparePlaces({
  choose: choosePlace,
  leave: back,
  last: {
    isThere: () => savedLast() !== null,
    // The sheet stays this step of the history, so trying again or a refresh opens it again.
    show: (fault, text) => {
      closePlaces();
      typed = text;
      showFault(fault, now.er ? null : hmoOf(now.hmo ?? savedLast()?.hmo), { typed: text });
    },
  },
});
onClick("#where-locate", () => {
  choosePlace("here");
});

addEventListener("popstate", ({ state }) => {
  if (onBack) {
    onBack();
    onBack = null;
    return;
  }
  const step = readStep(state);
  // Only the map opens or closes over the same results, so nothing is asked again.
  if (step?.step === "near" && step.chosen === now.chosen && mapped && !screens.results.hidden) {
    now = step;
    if (now.map) openMap(mapped, now.choice);
    else closeMap();
    return;
  }
  if (step && step.step !== "start") now = step;
  else {
    // The start shows the newest answers, not the ones it was left with. Only looking for an ER
    // from here does not replace a place that was typed before.
    const typed = now.er && (now.spot === null || now.spot === "here") ? step?.spot : null;
    now = {
      ...now,
      step: "start",
      spot: typed ?? now.spot,
      er: false,
      why: "",
      map: false,
      choice: null,
    };
    history.replaceState(now, "");
  }
  follow();
  // After a refresh, a closed sheet has no button to give the focus back to.
  if (now.step === "start" && document.activeElement === document.body) focusTitle("start");
});

/** A refresh lands on the same step. A new visit may already have both answers. */
async function start() {
  const step = isNewVisit() ? null : readStep(history.state);
  const { hash, pathname } = location;
  // The address loses the hospital it came with, so a copy of it opens the start.
  if (hash) history.replaceState(history.state, "", pathname);
  go(step ?? {}, "replaceState");
  started();
  const linked = step ? null : linkedIn(hash);
  if (linked !== null) {
    now.spot = linked;
    goOn("pushState");
  } else if (!step && now.hmo && (await isLocationAllowed())) {
    // By now the person may have tapped something themselves.
    if (now.step === "start" && !now.spot) go({ step: "near", spot: "here" }, "pushState");
  } else if (savedLast()) {
    // The page itself may have come from the phone.
    const fault = await cutOff();
    if (!fault) return;
    offerLast(faultOf(fault).title);
    // It moves the buttons under it.
    settle();
  }
}
void start();
