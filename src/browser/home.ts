import { ER, HOME, numberIn } from "../rules/address.ts";
import type { Point } from "../rules/distance.ts";
import { cardOf, choiceOf, memberOf, type Hmo } from "../rules/hmos.ts";
import {
  isUnnamed,
  statusOf,
  toLast,
  type AskedSpot,
  type Last,
  type Named,
  type Unnamed,
} from "../rules/last.ts";
import { directionsTo, pageOf } from "../rules/hospital.ts";
import { isNearbyAnswer, kindLabel, shortKind, type NearbyPlace } from "../rules/nearby.ts";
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
import { stepsIn } from "./steps.ts";
import { closePlaces, openPlaces, preparePlaces } from "./where.ts";
import { closeHmos, noteHmos, openHmos, prepareHmos } from "./which.ts";

// The page that this script runs in. Each has its own first screen, and shows the results of both.
const canonical = find("link[rel=canonical]", HTMLLinkElement);
const own = new URL(canonical.href).pathname;
// The nearest ER also shows in the page of the start. Its own page is there in two languages, and each
// keeps its title.
const erTitle = own === HOME.path ? ER.title : document.title;

const steps = stepsIn({
  own,
  history,
  location,
  savedHmo,
  isLocationAllowed,
  lookUp,
  show: follow,
  showMap(isOpen, choice) {
    if (!mapped || screens.results.hidden) return false;
    if (isOpen) openMap(mapped, choice);
    else closeMap();
    return true;
  },
  refill() {
    fillForm();
    // What it says moves the buttons.
    if (statusOf(steps.now.spot)) settle();
  },
  checkSignal: () => void offerWithoutSignal(),
});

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
  const { text, useOwn } = sayLink(steps.now, savedHmo());
  linkBox.hidden = !text;
  find("#linked-text", HTMLElement).textContent = text;
  useSaved.hidden = !useOwn;
  useSaved.textContent = useOwn;
}

function fillForm() {
  const { now } = steps;
  fillLinked();
  noteHmos(sayLink(now, savedHmo()).besideHmos);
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
  find("#asked-or", HTMLElement).hidden = steps.now.er;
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
  const { now } = steps;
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
    steps.chooseOnMap(null);
  openMap(mapped, steps.now.choice);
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
const hmoIn = (last: Last) => (steps.now.er ? null : choiceOf(last.hmo));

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

// Once `over` is aborted, something else is on the screen, and a late answer is dropped.
async function search(hmo: Hmo | null, spot: Named | Unnamed, over: AbortSignal) {
  const stale = () => over.aborted;
  const { chosen } = steps.now;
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
        steps.drop();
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
      if (steps.takeName(named)) void search(hmo, named, over);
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
      steps.typeInstead(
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

function openSpots() {
  const { spot, why } = steps.now;
  const isShared = isUnnamed(spot) && spot.status === "shared";
  openPlaces(sayWhyNot(spot) ?? why, typed || (isShared ? spot.typed : ""));
}

// What they typed before they went to the last results, to try again with.
let typed = "";

// The results of one page can show in the other. A bookmark takes this title, and the share menu of some
// phones this address in place of the real one.
function namePage() {
  document.title = steps.now.er ? erTitle : HOME.title;
  canonical.href = new URL(location.pathname, canonical.href).href;
}

function follow(over: AbortSignal, isBack: boolean) {
  closeHmos();
  closePlaces();
  closeMap();
  namePage();
  const { now } = steps;
  const hmo = choiceOf(now.hmo);
  if (now.step === "near" && (hmo || now.er) && now.spot) {
    void search(now.er ? null : hmo, now.spot, over);
    return;
  }
  const last = now.step === "last" ? savedLast() : null;
  if (last) {
    showLast("No connection", last, { hmo: hmoIn(last), spot: last.spot });
    return;
  }
  fillForm();
  if (screens.start.hidden) show("start");
  if (now.step === "hmo") openHmos();
  if (now.step === "spot") openSpots();
  typed = "";
  // After a refresh, a closed sheet has no button to give the focus back to.
  if (isBack && now.step === "start" && document.activeElement === document.body)
    focusTitle("start");
}

function onClick(selector: string, act: () => void) {
  find(selector, HTMLButtonElement).addEventListener("click", () => {
    act();
  });
}
onClick("#my-place", steps.askSpot);
onClick("#er-now", steps.findEr);
onClick("#use-saved", () => {
  steps.useSavedHmo();
  // This button is gone now.
  if (steps.now.step === "start") focusTitle("start");
});
if (own === HOME.path) {
  onClick("#my-hmo", steps.askHmo);
  onClick("#go", steps.search);
}
onClick("#asked", steps.leaveResults);
prepareMap({
  open() {
    if (mapped) steps.openMap();
  },
  close: steps.back,
  keep: steps.chooseOnMap,
});
onClick("#wait-type", () => {
  steps.typeInstead(
    steps.now.spot === "here"
      ? "We have not found you yet. Type a place instead."
      : "We have not found that place yet. Type another one instead.",
  );
});
onClick("#elsewhere", () => {
  steps.typeInstead();
});
onClick("#again", steps.tryAgain);
onClick("#saved-again", steps.tryAgain);
onClick("#offer-last", () => {
  if (savedLast()) steps.showLast();
  else {
    // They were cleared in another tab.
    offerLast(null);
    focusTitle("start");
  }
});
prepareHmos({
  choose(hmo) {
    saveHmo(hmo);
    // The sheet closes a moment later, and a double tap would then use a button under it.
    settle();
    steps.chooseHmo(hmo);
  },
  leave: steps.back,
});
const choosePlace = (spot: Named) => {
  settle();
  steps.chooseSpot(spot);
};
preparePlaces({
  choose: (spot) => {
    choosePlace(toNamed(spot));
  },
  leave: steps.back,
  last: {
    isThere: () => savedLast() !== null,
    // The sheet stays this step of the history, so trying again or a refresh opens it again.
    show: (fault, text) => {
      closePlaces();
      typed = text;
      const { er, hmo } = steps.now;
      showFault(fault, er ? null : choiceOf(hmo ?? savedLast()?.hmo), { typed: text });
    },
  },
});
onClick("#where-locate", () => {
  choosePlace("here");
});

addEventListener("popstate", steps.popped);

// The page itself may have come from the phone.
async function offerWithoutSignal() {
  if (!savedLast()) return;
  const fault = await cutOff();
  if (!fault) return;
  offerLast(faultOf(fault).title);
  // It moves the buttons under it.
  settle();
}

steps.open(isNewVisit());
started();
