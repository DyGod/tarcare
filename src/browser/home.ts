import { ER, hashOf, HOME, numberIn, readAddress, sayingOf } from "../rules/address.ts";
import type { Point } from "../rules/distance.ts";
import { cardOf, choiceOf, memberOf, type Hmo } from "../rules/hmos.ts";
import {
  isNamed,
  isUnnamed,
  statusOf,
  toLast,
  type AskedSpot,
  type Last,
  type Named,
  type Unnamed,
} from "../rules/last.ts";
import { directionsTo, pageOf } from "../rules/hospital.ts";
import {
  isNearbyAnswer,
  isObject,
  kindLabel,
  shortKind,
  type NearbyPlace,
} from "../rules/nearby.ts";
import { pinsFor } from "../rules/pins.ts";
import { isSpotsAnswer, type Spot } from "../rules/spots.ts";
import {
  sayAsked,
  sayLast,
  sayLink,
  sayPlace,
  sayResults,
  saySaved,
  sayWhyNot,
  type Results,
} from "../rules/wording.ts";
import { isLocationAllowed, locate } from "./here.ts";
import { closeMap, openMap, prepareMap, type Wanted } from "./map.ts";
import { ask, cutOff, faultOf, find, isNewVisit, settle, SLOW_MS, started } from "./page.ts";
import { passDraft, savedHmo, savedLast, saveHmo, saveLast } from "./saved.ts";
import "./taps.ts";
import { closePlaces, openPlaces, preparePlaces } from "./where.ts";
import { closeHmos, noteHmos, openHmos, prepareHmos } from "./which.ts";

// Where the person is in the page, and their two answers. It is kept in the browser's history, so Back
// and refresh work even when nothing can be saved. For results, the address says the same. Neither
// ever holds a position, because the browser keeps both after the tab is closed. A position from the
// phone is only "here", so a refresh asks for it again. That of a spot is looked up again.
interface Step {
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

// The page that this script runs in. Each has its own first screen, and shows the results of both.
const canonical = find("link[rel=canonical]", HTMLLinkElement);
const own = new URL(canonical.href).pathname;
// Where the nearest ER shows. The page for it is there in two languages, and each keeps its own title.
const erPage = own === HOME.path ? ER : { path: own, title: document.title };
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

const addressOf = ({ step, hmo, spot, er, map, choice }: Step) => {
  const { path } = er ? erPage : HOME;
  if (step !== "near" || !spot) return path;
  const near = spot === "here" ? spot : spot.slug;
  const others = spot !== "here" && spot.others === true;
  return path + hashOf({ hmo: er ? null : hmo, near, others, map, at: map ? choice : null });
};

function mark(change: Partial<Step>, how: "pushState" | "replaceState") {
  now = { ...now, ...change };
  history[how](now, "", addressOf(now));
}

function readStep(state: unknown): Step | null {
  if (!isObject(state)) return null;
  const { step, why, chosen } = state;
  // Not "last", because a refresh first finds out if there is still no signal.
  if (step !== "start" && step !== "hmo" && step !== "spot" && step !== "near") return null;
  const linked = state.linked === true;
  const hmo = choiceOf(state.hmo)?.id ?? (linked ? null : savedHmo());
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

const screens = {
  start: find("#start", HTMLElement),
  wait: find("#wait", HTMLElement),
  problem: find("#problem", HTMLElement),
  results: find("#results", HTMLElement),
};
const side = find("#side", HTMLElement);
const asked = find("#asked", HTMLButtonElement);
const waitTitle = find("#wait-title", HTMLElement);
const waitMaps = find("#wait-maps", HTMLElement);
const waitLast = find("#wait-last", HTMLButtonElement);
const offer = find("#offer", HTMLElement);
const linkBox = find("#linked", HTMLElement);
const useSaved = find("#use-saved", HTMLButtonElement);
const waitType = find("#wait-type", HTMLElement);
const savedBox = find("#saved", HTMLElement);
const riskBox = find("#risk", HTMLElement);
const closerBox = find("#closer", HTMLElement);
const list = find("#places", HTMLElement);
const resultsTop = find("#results-top", HTMLElement);
const toMap = find("#to-map", HTMLElement);
const placeTemplate = find("#place", HTMLTemplateElement);

// The results on the screen, with what the page says about them.
interface Shown extends Results {
  said: ReturnType<typeof sayResults>;
}

function show(name: keyof typeof screens, shown: Shown | null = null) {
  for (const [key, screen] of Object.entries(screens)) screen.hidden = key !== name;
  side.hidden = name === "start";
  savedBox.hidden = !shown?.isSaved;
  riskBox.hidden = !shown;
  closerBox.hidden = !shown?.answer.infirmary;
  // These stand before the title, where a screen reader starts.
  const said = screens[name].contains(linkBox) ? [linkBox] : [];
  const notices = [savedBox, riskBox, closerBox, ...said].filter((box) => !box.hidden);
  titleOf(name).setAttribute("aria-describedby", notices.map(({ id }) => `${id}-text`).join(" "));
  // The tarsier explains that nothing matched.
  const isExplained = shown?.said.isUnlisted === true;
  find("main", HTMLElement).classList.toggle("no-match", name === "results" && isExplained);
  find("#perch", HTMLElement).hidden = name === "results" && !isExplained;
  document.body.classList.toggle("looking", name === "wait");
  scrollTo(0, 0);
  settle();
  focusTitle(name);
}
const titleOf = (name: keyof typeof screens) => find(`#${name}-title`, HTMLElement);
const focusTitle = (name: keyof typeof screens) => {
  titleOf(name).focus({ preventScroll: true });
};

const drawCard = (within: Element, hmo: Hmo | null) => {
  find("use", SVGUseElement, within).setAttribute("href", cardOf(hmo));
};

function fillLinked() {
  const { text, useOwn } = sayLink(now, savedHmo());
  linkBox.hidden = !text;
  find("#linked-text", HTMLElement).textContent = text;
  useSaved.hidden = !useOwn;
  useSaved.textContent = useOwn;
}

function fillForm() {
  fillLinked();
  offer.after(linkBox);
  if (own !== HOME.path) return;
  const hmo = choiceOf(now.hmo);
  const fill = (selector: string, answer: string | null | undefined) => {
    const field = find(selector, HTMLButtonElement);
    field.classList.toggle("filled", Boolean(answer));
    find("b", HTMLElement, field).textContent = answer || "Choose";
    return field;
  };
  drawCard(fill("#my-hmo", hmo?.name), hmo);
  fill("#my-place", sayPlace(now.spot));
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

function fillAllWays(within: ParentNode, place: NearbyPlace) {
  fillWays(within, place);
  find("[data-phone]", HTMLElement, within).textContent = place.phone?.show ?? "";
  find("[data-no-phone]", HTMLElement, within).hidden = Boolean(place.phone);
}

function rowFor(place: NearbyPlace, shown: Shown) {
  const { hmo, answer, said } = shown;
  const row = document.importNode(placeTemplate.content, true);
  const page = find("[data-page]", HTMLAnchorElement, row);
  page.href = page.dataset.page = pageOf(place.id);
  page.textContent = place.name;
  find("[data-er]", HTMLElement, row).hidden = place.id !== answer.er.id;
  find("[data-km]", HTMLElement, row).textContent = said.km(place);
  find("[data-kind]", HTMLElement, row).textContent = shortKind(place);
  find("[data-kind-whole]", HTMLElement, row).textContent = kindLabel(place);
  find("[data-town]", HTMLElement, row).textContent = place.town;
  const checked = find("[data-checked]", HTMLElement, row);
  const day = said.checked(place);
  if (day) {
    checked.title = `Checked ${day}`;
    find("[data-day]", HTMLElement, checked).textContent = day;
  } else checked.remove();
  const report = find("[data-report]", HTMLAnchorElement, row);
  report.ariaLabel = `Suggest an update for ${place.name}`;
  report.addEventListener("click", (event) => {
    // A new tab cannot read it, so it would wait here for the next form.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const { id, name, town: area } = place;
    const member = memberOf(hmo);
    passDraft({
      hospital: { place: id, name, area },
      fields: member ? { hmo: member.id } : {},
    });
  });
  fillAllWays(row, place);
  return row;
}

let mapped: Wanted | null = null;
const youAt = (spot: Named) => (spot === "here" ? "You" : spot.name);

function fillAsked(hmo: Hmo | null, spot: AskedSpot, isSaved: boolean) {
  const { what, near } = sayAsked(hmo, spot, isSaved);
  drawCard(asked, hmo);
  find("svg", SVGElement, asked).toggleAttribute("hidden", !memberOf(hmo));
  find("#asked-hmo", HTMLElement).textContent = what;
  find("#asked-near", HTMLElement).textContent = near;
  find("#asked-or", HTMLElement).hidden = now.er;
}

function fillNotices({ answer: { er, infirmary }, hmo, said }: Shown) {
  fillWays(riskBox, er);
  riskBox.classList.toggle("first", !said.er.isPinned);
  find(".small-ways", HTMLElement, riskBox).hidden = !hmo;
  find("[data-near]", HTMLElement, riskBox).textContent = said.er.near;
  find(".in-list", HTMLElement, riskBox).textContent = said.er.inList;
  find("[data-phone]", HTMLElement, riskBox).textContent = said.er.phone;
  if (hmo) savedBox.after(closerBox);
  else list.after(closerBox);
  if (!infirmary) return;
  fillAllWays(closerBox, infirmary);
  find("[data-near]", HTMLElement, closerBox).textContent = said.infirmary;
}

// `at` is where they are, for the map. It is only here, and never saved. A saved answer has none.
function showAnswer(results: Results, at: Point | null) {
  const said = sayResults(results, new Date());
  const shown = { ...results, said };
  const { answer, hmo, spot, isSaved } = results;
  const { places, title, note } = said;
  fillNotices(shown);
  if (!places.length) {
    showProblem(title, note, "elsewhere", shown);
    return;
  }
  find("#results-title", HTMLElement).textContent = title;
  const noteBox = find("#results-note", HTMLElement);
  noteBox.textContent = note;
  noteBox.hidden = !note;
  resultsTop.classList.toggle("unseen", !hmo && !isSaved);
  find("#about-hmo", HTMLElement).hidden = !said.hasHmo;
  find("#more-may", HTMLElement).hidden = said.isUnlisted;
  fillLinked();
  // Saved results already say it when something else was asked for.
  if (isSaved && (now.step !== "near" || (hmo?.id ?? null) !== now.hmo)) linkBox.hidden = true;
  list.before(linkBox);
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
  if (!now.map || !mapped) return;
  // A link can name a hospital that is not in these results.
  if (now.choice !== null && !mapped.pins.some(({ place }) => place.id === now.choice))
    mark({ choice: null }, "replaceState");
  openMap(mapped, now.choice);
}

// Trying again only helps when the answer could change. Otherwise another place might.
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

// Someone who wants only the nearest ER gets the one in the last answer, whatever that was for.
const hmoIn = (last: Last) => (now.er ? null : choiceOf(last.hmo));

// Offers the last results on the start too, and says why. Without a reason it takes that back.
function offerLast(why: string | null) {
  const last = savedLast();
  offer.hidden = !last || !why;
  if (!last || !why) return;
  find("[data-why]", HTMLElement, offer).textContent = `${why}.`;
  find("[data-what]", HTMLElement, offer).textContent = sayLast(last, hmoIn(last), new Date());
}

// `asked` is what they wanted now. The answer may be for something else, and then says so.
function showLast(why: string, last: Last, asked: { hmo: Hmo | null; spot: AskedSpot }) {
  find("#saved-why", HTMLElement).textContent = `${why}.`;
  const { at, other } = saySaved(last, asked, new Date());
  find("#saved-at", HTMLElement).textContent = at;
  const otherBox = find("#saved-other", HTMLElement);
  otherBox.hidden = !other;
  otherBox.textContent = other;
  const { answer, spot } = last;
  const hmo = hmoIn(last);
  fillAsked(hmo, spot, true);
  showAnswer({ answer, hmo, spot, isSaved: true }, null);
}

function showFault(fault: unknown, hmo: Hmo | null, spot: AskedSpot) {
  const { title, text } = faultOf(fault);
  const last = savedLast();
  offerLast(title);
  if (last) showLast(title, last, { hmo, spot });
  else showProblem(title, text, "again");
}

// Goes up with every new search or step, so a late answer to an old one is dropped.
let latest = 0;

// Where each spot is that was chosen or looked up since the page was opened.
const points = new Map<string, Point>();
function toNamed({ name, area, slug, shared, lat, lon }: Spot) {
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
        typed: "typed" in spot ? spot.typed : spot.name,
        slug,
        status: answer.named ? ("shared" as const) : ("unknown" as const),
      };
  return { ...named, ...(others && { others }) };
}

// Before there is an HMO to search for, a link can already have a place that we do not know.
async function nameSpot() {
  const { spot, step } = now;
  if (step === "near" || step === "last" || !isUnnamed(spot) || spot.status) return;
  let named: Named | Unnamed;
  try {
    named = await lookUp(spot);
  } catch {
    // The search looks for it again, and says what is wrong.
    return;
  }
  if (now.spot !== spot || now.step === "near" || now.step === "last") return;
  mark({ spot: named }, "replaceState");
  fillForm();
  noteInHmos();
  // What it says moves the buttons.
  if (statusOf(named)) settle();
}

async function search(hmo: Hmo | null, spot: Named | Unnamed) {
  const mine = ++latest;
  const stale = () => mine !== latest;
  const { chosen } = now;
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
        if (last) showLast("Still waiting", last, { hmo, spot });
      };
    }, SLOW_MS);
  };
  fillAsked(hmo, spot, false);

  let at = spot === "here" ? undefined : points.get(spot.slug);
  if (spot !== "here" && (!at || "typed" in spot)) {
    const isHospital = numberIn(spot.slug) !== null;
    const slow = wait(
      `Finding the ${isHospital ? "hospital" : "place"}`,
      "Still looking. Your signal may be slow.",
      true,
    );
    show("wait");
    try {
      const named = await lookUp(spot);
      if (stale()) return;
      if (statusOf(named)) typeInstead("", named);
      else {
        mark({ spot: named }, "replaceState");
        void search(hmo, named);
      }
    } catch (error) {
      if (!stale()) showFault(error, hmo, spot);
    } finally {
      clearTimeout(slow);
    }
    return;
  }

  if (!at) {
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
    const except = spot !== "here" && spot.others ? Number(spot.slug) : undefined;
    const member = memberOf(hmo);
    const wanted = { ...at, except, ...(member && { hmo: member.id }) };
    const answer = await ask("/api/nearby", wanted, isNearbyAnswer);
    if (stale()) return;
    offerLast(null);
    if (answer.covered) {
      saveLast(toLast(hmo?.id ?? null, spot, at, answer, new Date()), chosen);
      showAnswer({ answer, hmo, spot, isSaved: false }, at);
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

const noteInHmos = () => {
  noteHmos(sayLink(now, savedHmo()).besideHmos);
};

function openSpots() {
  const { spot, why } = now;
  const isShared = isUnnamed(spot) && spot.status === "shared";
  openPlaces(sayWhyNot(spot) ?? why, typed || (isShared ? spot.typed : ""));
}

// What they typed before they went to the last results, to try again with.
let typed = "";

// The results of one page can show in the other. A bookmark takes this title, and the share menu of some
// phones this address in place of the real one.
function namePage() {
  const { path, title } = now.er ? erPage : HOME;
  document.title = title;
  canonical.href = new URL(path, canonical.href).href;
}

function follow() {
  closeHmos();
  closePlaces();
  closeMap();
  namePage();
  const hmo = choiceOf(now.hmo);
  if (now.step === "near" && (hmo || now.er) && now.spot) {
    void search(now.er ? null : hmo, now.spot);
    return;
  }
  latest += 1;
  const last = now.step === "last" ? savedLast() : null;
  if (last) {
    showLast("No connection", last, { hmo: hmoIn(last), spot: last.spot });
    return;
  }
  fillForm();
  if (screens.start.hidden) show("start");
  noteInHmos();
  if (now.step === "hmo") openHmos();
  if (now.step === "spot") openSpots();
  typed = "";
}

const isOnMap = () => now.step === "near" && now.map;

// What a new choice does not take over. A map that a link asks for stays wanted until it has opened.
const afresh = () => ({
  fills: false,
  why: "",
  chosen: Date.now(),
  ...(now.step === "near" && { map: false, choice: null }),
});

function go(change: Partial<Step>, how: "pushState" | "replaceState") {
  mark({ ...afresh(), ...change }, how);
  follow();
}

// The map is a step over the results, so that Back closes it.
function markMap(choice: number | null) {
  // Closing the map keeps the place in the list, and the browser would move it.
  history.scrollRestoration = "manual";
  mark({ map: true, choice }, "pushState");
}

const back = () => {
  history.back();
};

function goOn(how: "pushState" | "replaceState") {
  const { map, choice, fills } = now;
  const step = !now.hmo && !now.er ? "hmo" : !now.spot || statusOf(now.spot) ? "spot" : "near";
  if (fills && step === "near") {
    // The start is the step before the sheet. Forward opens the sheet again, with the new answer.
    mark({}, "replaceState");
    settle();
    back();
    return;
  }
  if (step !== "near" || !map) {
    go({ step, fills }, how);
    return;
  }
  mark({ ...afresh(), step, map: false, choice: null }, how);
  markMap(choice);
  follow();
}

let onBack: (() => void) | null = null;

// For what takes the place of the results. The map is a step over them, and goes with them.
function instead(act: () => void) {
  if (!isOnMap()) {
    act();
    return;
  }
  onBack = act;
  history.back();
}

// For when the current screen is of no more use. Back then leads to the start.
function typeInstead(why = "", spot: Step["spot"] = null) {
  instead(() => {
    go({ step: "spot", spot, why }, "replaceState");
  });
}

function onClick(selector: string, act: () => void) {
  find(selector, HTMLButtonElement).addEventListener("click", () => {
    act();
  });
}
onClick("#my-place", () => {
  // The page of the nearest ER asks for nothing else, so there it goes on by itself.
  go({ step: "spot", fills: !now.er }, "pushState");
});
// Always from where they are now, because a place typed earlier may be far away.
onClick("#er-now", () => {
  now = { ...now, spot: "here", er: true };
  goOn("pushState");
});
onClick("#use-saved", () => {
  instead(() => {
    // The rest of the link still counts.
    now = { ...now, hmo: savedHmo(), linked: false };
    if (now.step === "start") {
      go({}, "replaceState");
      // This button is gone now.
      focusTitle("start");
    } else goOn("replaceState");
  });
});
if (own === HOME.path) {
  onClick("#my-hmo", () => {
    go({ step: "hmo", fills: true }, "pushState");
  });
  onClick("#go", () => {
    goOn("pushState");
  });
}
onClick("#asked", () => {
  // The map is a step of its own.
  history.go(isOnMap() ? -2 : -1);
});
prepareMap({
  open: () => {
    if (!mapped) return;
    markMap(null);
    openMap(mapped, null);
  },
  close: back,
  keep: (choice) => {
    mark({ choice }, "replaceState");
  },
});
onClick("#wait-type", () => {
  typeInstead(
    now.spot === "here"
      ? "We have not found you yet. Type a place instead."
      : "We have not found that place yet. Type another one instead.",
  );
});
onClick("#elsewhere", () => {
  typeInstead();
});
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
    now = { ...now, hmo, linked: false };
    goOn("replaceState");
  },
  leave: back,
});
const choosePlace = (spot: Named) => {
  now = { ...now, spot };
  goOn("replaceState");
};
preparePlaces({
  choose: (spot) => {
    choosePlace(toNamed(spot));
  },
  leave: back,
  last: {
    isThere: () => savedLast() !== null,
    // The sheet stays this step of the history, so trying again or a refresh opens it again.
    show: (fault, text) => {
      closePlaces();
      typed = text;
      showFault(fault, now.er ? null : choiceOf(now.hmo ?? savedLast()?.hmo), { typed: text });
    },
  },
});
onClick("#where-locate", () => {
  choosePlace("here");
});

addEventListener("popstate", () => {
  // Back to an earlier visit of the same path, Safari leaves it out of the event.
  const state: unknown = history.state;
  if (onBack) {
    onBack();
    onBack = null;
    return;
  }
  // Someone changed the address by hand, or chose a city. Each step of ours has a state.
  if (state === null) {
    if (isElsewhere()) location.reload();
    else void visit(now.step === "start" ? "replaceState" : "pushState");
    return;
  }
  const step = readStep(state);
  // Only the map opens or closes over the same results, so nothing is asked again.
  if (step?.step === "near" && step.chosen === now.chosen && mapped && !screens.results.hidden) {
    // This step may not have the name of the spot yet, which was looked up in the other one.
    mark({ map: step.map, choice: step.choice }, "replaceState");
    if (now.map) openMap(mapped, now.choice);
    else closeMap();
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
    latest += 1;
    location.reload();
    return;
  }
  follow();
  void nameSpot();
  // After a refresh, a closed sheet has no button to give the focus back to.
  if (now.step === "start" && document.activeElement === document.body) focusTitle("start");
});

// The page itself may have come from the phone.
async function offerWithoutSignal() {
  if (!savedLast()) return;
  const fault = await cutOff();
  if (!fault) return;
  offerLast(faultOf(fault).title);
  // It moves the buttons under it.
  settle();
}

function spotIn(near: string | null, others: boolean): Step["spot"] {
  if (near === null || near === "here") return near;
  if (!near) return { typed: "", slug: near, status: "unknown" };
  if (numberIn(near) === null) return { typed: sayingOf(near), slug: near };
  if (others) return { typed: "the hospital you came from", slug: near, others };
  return { typed: "the hospital in this link", slug: near };
}

// Someone opens one of our addresses, or changes it by hand. The start always comes first, so that Back
// leads there. When it is what they come from, it is there already.
async function visit(how: "pushState" | "replaceState") {
  const link = readAddress(location.hash || location.search);
  const er = own !== HOME.path;
  const linked = link.hmo !== null && !er;
  const hmo = linked ? (choiceOf(link.hmo)?.id ?? null) : savedHmo();
  const spot = spotIn(link.near, link.others);
  go(
    {
      step: "start",
      hmo,
      linked,
      er,
      spot,
      map: link.map,
      choice: link.at,
    },
    "replaceState",
  );
  started();
  const mine = now;
  // A returning visitor finds the start filled in. The page of the nearest ER asks for nothing more.
  const next = spot ?? (er || (hmo && !linked) ? "here" : null);
  const isKnown = hmo !== null || !linked;
  // A link never makes the browser ask for the location. A tap does.
  if (next && isKnown && (next !== "here" || (await isLocationAllowed()))) {
    // By now the person may have tapped something themselves.
    if (now !== mine) return;
    if (!er && !spot) {
      mark({ spot: next }, "replaceState");
      fillForm();
      await offerWithoutSignal();
      return;
    }
    now = { ...now, spot: next };
    goOn(how);
    void nameSpot();
  } else {
    void nameSpot();
    await offerWithoutSignal();
  }
}

const step = isNewVisit() ? null : readStep(history.state);
if (step) {
  go(step, "replaceState");
  started();
  void nameSpot();
  void offerWithoutSignal();
} else void visit("pushState");
