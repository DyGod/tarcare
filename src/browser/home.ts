import { ER, HOME } from "../rules/address.ts";
import type { Point } from "../rules/distance.ts";
import { cardOf, choiceOf, memberOf, type Hmo } from "../rules/hmos.ts";
import { isUnnamed, statusOf, type AskedSpot, type Named } from "../rules/last.ts";
import { directionsTo, pageOf } from "../rules/hospital.ts";
import { kindLabel, shortKind, type NearbyPlace } from "../rules/nearby.ts";
import { pinsFor } from "../rules/pins.ts";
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
import { find, isNewVisit, settle, started } from "./page.ts";
import { passDraft, savedHmo, savedLast, saveHmo, saveLast } from "./saved.ts";
import { searchIn, type Kept, type Seen } from "./search.ts";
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
  lookUp: (spot) => search.lookUp(spot),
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
  checkSignal: () => void search.checkSignal(),
});
const search = searchIn({ steps, locate, savedLast, saveLast, show: showSeen, offer: offerLast });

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
  const { text, useOwn, besideHmos } = sayLink(steps.now, savedHmo());
  linkBox.hidden = !text;
  find("#linked-text", HTMLElement).textContent = text;
  useSaved.hidden = !useOwn;
  useSaved.textContent = useOwn;
  noteHmos(besideHmos);
}

function fillForm() {
  const { now } = steps;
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

// Offers the last results on the start too, and says why. Without any it takes that back.
function offerLast(kept: Kept | null) {
  offer.hidden = !kept;
  if (!kept) return;
  const { why, last, hmo } = kept;
  find("[data-why]", HTMLElement, offer).textContent = `${why}.`;
  find("[data-what]", HTMLElement, offer).textContent = sayLast(last, hmo, new Date());
  // It moves the buttons under it.
  settle();
}

function showLast({ why, last, hmo }: Kept, asked: { hmo: Hmo | null; spot: AskedSpot }) {
  find("#saved-why", HTMLElement).textContent = `${why}.`;
  const { at, other } = saySaved(last, asked, new Date());
  find("#saved-at", HTMLElement).textContent = at;
  const otherBox = find("#saved-other", HTMLElement);
  otherBox.hidden = !other;
  otherBox.textContent = other;
  const { answer, spot } = last;
  fillAsked(hmo, spot, true);
  showAnswer({ answer, hmo, spot, isSaved: true }, null);
}

function showSeen(seen: Seen) {
  switch (seen.screen) {
    case "wait":
      if (seen.isNew) fillAsked(seen.hmo, seen.spot, false);
      waitTitle.textContent = seen.text;
      waitMaps.hidden = waitType.hidden = waitLast.hidden = true;
      if (seen.isNew) show("wait");
      break;
    case "slow":
      waitTitle.textContent = seen.text;
      waitMaps.hidden = false;
      waitType.hidden = !seen.canType;
      waitType.classList.toggle("solid", !seen.takeLast);
      waitLast.hidden = !seen.takeLast;
      waitLast.onclick = seen.takeLast;
      break;
    case "results":
      showAnswer(seen.results, seen.at);
      break;
    case "last":
      showLast(seen.kept, seen.asked);
      break;
    case "problem":
      showProblem(seen.title, seen.text, seen.next);
      break;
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
    void search.look(now.er ? null : hmo, now.spot, over);
    return;
  }
  if (now.step === "last" && search.showLast()) return;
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
    choosePlace(search.choose(spot));
  },
  leave: steps.back,
  last: {
    isThere: () => savedLast() !== null,
    // The sheet stays this step of the history, so trying again or a refresh opens it again.
    show: (fault, text) => {
      closePlaces();
      typed = text;
      const { er, hmo } = steps.now;
      search.fail(fault, er ? null : choiceOf(hmo ?? savedLast()?.hmo), { typed: text });
    },
  },
});
onClick("#where-locate", () => {
  choosePlace("here");
});

addEventListener("popstate", steps.popped);

steps.open(isNewVisit());
started();
