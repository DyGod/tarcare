import { ER, hashOf, HOME, numberIn, readAddress, sayingOf } from "../rules/address.ts";
import type { Point } from "../rules/distance.ts";
import { formatAbout, formatKm } from "../rules/distance.ts";
import { cardOf, choiceOf, NO_HMO, type Hmo } from "../rules/hmos.ts";
import {
  formatSaved,
  isAnswerTo,
  isNamed,
  toLast,
  type AskedSpot,
  type Last,
  type Named,
} from "../rules/last.ts";
import { directionsTo, pageOf } from "../rules/hospital.ts";
import { formatDay } from "../rules/listings.ts";
import {
  isMatch,
  isNearbyAnswer,
  isObject,
  isPinned,
  kindLabel,
  REACH_KM,
  shortKind,
  type FoundNearby,
  type NearbyPlace,
} from "../rules/nearby.ts";
import { pinsFor } from "../rules/pins.ts";
import { isSpotsAnswer, nameWithArea, type Spot } from "../rules/spots.ts";
import { isLocationAllowed, locate } from "./here.ts";
import { closeMap, openMap, prepareMap, type Wanted } from "./map.ts";
import { ask, cutOff, faultOf, find, isNewVisit, settle, SLOW_MS, started } from "./page.ts";
import { passDraft, savedHmo, savedLast, saveHmo, saveLast } from "./saved.ts";
import "./taps.ts";
import { closePlaces, openPlaces, preparePlaces } from "./where.ts";
import { closeHmos, noteHmos, openHmos, prepareHmos } from "./which.ts";

// What an address names, until we have looked up its real name. `typed` stands in for that.
interface Unnamed {
  typed: string;
  slug: string;
  others?: true;
  // Why it has none. It is then no answer, and the page asks for another.
  status?: "unknown" | "shared";
}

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

const isUnnamed = (value: unknown): value is Unnamed =>
  isObject(value) && typeof value.typed === "string" && typeof value.slug === "string";
const statusOf = (spot: Step["spot"]) => (isUnnamed(spot) ? spot.status : undefined);
const UNKNOWN_PLACE = "We do not know the place in this link.";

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

// With null for the HMO, only the nearest ER is shown. `last` is there when this is a saved answer.
interface Shown {
  answer: FoundNearby;
  hmo: Hmo | null;
  spot: Named;
  last: Last | null;
  // Where they are, for the map. It is only here, and never saved. A saved answer has none.
  at: Point | null;
}

// Without an HMO there is nothing to match.
const isNoMatch = ({ hmo, answer }: Shown) =>
  hmo !== null && hmo !== NO_HMO && !answer.places.every(isMatch);

function show(name: keyof typeof screens, shown: Shown | null = null) {
  for (const [key, screen] of Object.entries(screens)) screen.hidden = key !== name;
  side.hidden = name === "start";
  savedBox.hidden = !shown?.last;
  riskBox.hidden = !shown;
  closerBox.hidden = !shown?.answer.infirmary;
  // These stand before the title, where a screen reader starts.
  const said = screens[name].contains(linkBox) ? [linkBox] : [];
  const notices = [savedBox, riskBox, closerBox, ...said].filter((box) => !box.hidden);
  titleOf(name).setAttribute("aria-describedby", notices.map(({ id }) => `${id}-text`).join(" "));
  // The tarsier explains that nothing matched.
  const isExplained = shown !== null && isNoMatch(shown);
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

// What someone looks for. Without a choice, that is only the nearest ER.
const wantedBy = (hmo: Hmo | null) => {
  if (!hmo) return "the nearest ER";
  return hmo === NO_HMO ? "all hospitals" : hmo.name;
};
const headingOf = (hmo: Hmo | null) => {
  if (!hmo) return "Nearest ER";
  return hmo === NO_HMO ? "All hospitals" : hmo.name;
};

function sayLinked(hmo: Hmo | null, isOther: boolean) {
  const { spot } = now;
  const status = statusOf(spot);
  const isUnknown = now.linked && !now.er && !hmo;
  if (isUnknown && status === "unknown") return "We do not know the HMO or the place in this link.";
  return [
    status === "unknown" && UNKNOWN_PLACE,
    status === "shared" && isUnnamed(spot) && `Several places are called ${spot.typed}.`,
    isUnknown && "We do not know the HMO in this link.",
    isOther && hmo && `This link is for ${wantedBy(hmo)}`,
  ]
    .filter(Boolean)
    .join(" ");
}

function fillLinked() {
  const hmo = choiceOf(now.hmo);
  const own = choiceOf(savedHmo());
  const isOther = now.linked && !now.er && own !== null && own !== hmo;
  const said = sayLinked(hmo, isOther);
  linkBox.hidden = !said;
  find("#linked-text", HTMLElement).textContent = said;
  useSaved.hidden = !isOther;
  useSaved.textContent = own === NO_HMO ? "Show all hospitals" : `Use ${own?.name ?? ""}`;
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
  fill("#my-place", placeOf(now.spot));
}

// Never the words of a link, which anyone can write.
function placeOf(spot: Step["spot"]) {
  if (!spot || statusOf(spot)) return null;
  if (spot === "here") return "My location";
  if (!isUnnamed(spot)) return nameWithArea(spot);
  return numberIn(spot.slug) === null
    ? "The place in this link"
    : spot.typed.replace(/^the/, "The");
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

// The saved distances are from roughly where they were, so they are not shown as exact.
const isRough = ({ spot, last }: Shown) => last !== null && spot === "here";
const kmOf = (km: number, shown: Shown) => (isRough(shown) ? formatAbout(km) : formatKm(km));

function fillAllWays(within: ParentNode, place: NearbyPlace) {
  fillWays(within, place);
  find("[data-phone]", HTMLElement, within).textContent = place.phone?.show ?? "";
  find("[data-no-phone]", HTMLElement, within).hidden = Boolean(place.phone);
}

function rowFor(place: NearbyPlace, shown: Shown) {
  const { hmo, answer } = shown;
  const row = document.importNode(placeTemplate.content, true);
  const page = find("[data-page]", HTMLAnchorElement, row);
  page.href = page.dataset.page = pageOf(place.id);
  page.textContent = place.name;
  find("[data-er]", HTMLElement, row).hidden = place.id !== answer.er.id;
  find("[data-km]", HTMLElement, row).textContent = kmOf(place.km, shown);
  find("[data-kind]", HTMLElement, row).textContent = shortKind(place);
  find("[data-kind-whole]", HTMLElement, row).textContent = kindLabel(place);
  find("[data-town]", HTMLElement, row).textContent = place.town;
  const checked = find("[data-checked]", HTMLElement, row);
  // Without an HMO, nobody could tell what was checked.
  if (hmo && place.checked) {
    const day = formatDay(place.checked, new Date());
    checked.title = `Checked ${day}`;
    find("[data-day]", HTMLElement, checked).textContent = day;
  } else checked.remove();
  const report = find("[data-report]", HTMLAnchorElement, row);
  report.ariaLabel = `Suggest an update for ${place.name}`;
  report.addEventListener("click", (event) => {
    // A new tab cannot read it, so it would wait here for the next form.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const { id, name, town: area } = place;
    passDraft({
      hospital: { place: id, name, area },
      fields: hmo && hmo !== NO_HMO ? { hmo: hmo.id } : {},
    });
  });
  fillAllWays(row, place);
  return row;
}

let mapped: Wanted | null = null;
const youAt = (spot: Named) => (spot === "here" ? "You" : spot.name);

const nameAndKm = ({ name, km }: NearbyPlace, shown: Shown) =>
  `${name}, ${kmOf(km, shown)}${isRough(shown) ? " from where you were" : ""}`;

// They may be somewhere else by now, so an old answer is never "near you".
function nearOf(spot: AskedSpot, last: Last | null = null) {
  if (spot === "here") return last ? "where you were" : "you";
  return "typed" in spot ? spot.typed : spot.name;
}
// So that nobody thinks we mean the hospital they came from.
const otherThan = (spot: Named) => (spot !== "here" && spot.others ? "other " : "");
const nameOf = (hmo: Hmo | null, near: string) => `${headingOf(hmo)} near ${near}`;

// The nearest ER on its own has no title with the area under it.
const askedNear = (hmo: Hmo | null, spot: AskedSpot, last: Last | null = null) =>
  hmo || spot === "here" || "typed" in spot ? nearOf(spot, last) : nameWithArea(spot);

function fillAsked(hmo: Hmo | null, near: string) {
  drawCard(asked, hmo);
  find("svg", SVGElement, asked).toggleAttribute("hidden", !hmo || hmo === NO_HMO);
  find("#asked-hmo", HTMLElement).textContent = headingOf(hmo);
  find("#asked-near", HTMLElement).textContent = `near ${near}`;
  find("#asked-or", HTMLElement).hidden = now.er;
}

function fillNotices(shown: Shown, places: NearbyPlace[]) {
  const { er, infirmary } = shown.answer;
  const pinned = isPinned(er, places);
  fillWays(riskBox, er);
  riskBox.classList.toggle("first", !pinned);
  find(".small-ways", HTMLElement, riskBox).hidden = !shown.hmo;
  find(".in-list", HTMLElement, riskBox).textContent =
    shown.hmo && !pinned ? ", marked ER in the list." : "";
  find("[data-phone]", HTMLElement, riskBox).textContent = (pinned && er.phone?.show) || "";
  // On its own, the ER comes straight after the advice, so its name is not said twice.
  find("[data-near]", HTMLElement, riskBox).textContent = shown.hmo
    ? `${nameAndKm(er, shown)}${pinned ? "." : ""}`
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
  const isUnlisted = isNoMatch(shown);
  find("#results-title", HTMLElement).textContent = titleFor(shown, isUnlisted);
  const note = find("#results-note", HTMLElement);
  note.textContent = noteFor(shown, isUnlisted);
  note.hidden = !note.textContent;
  resultsTop.classList.toggle("unseen", !hmo && !last);
  find("#about-hmo", HTMLElement).hidden = !hmo || hmo === NO_HMO;
  find("#more-may", HTMLElement).hidden = isUnlisted;
  fillNotices(shown, places);
  fillLinked();
  // Saved results already say it when something else was asked for.
  if (last && (now.step !== "near" || last.hmo !== now.hmo)) linkBox.hidden = true;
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
  find("[data-what]", HTMLElement, offer).textContent =
    `${nameOf(hmoIn(last), nearOf(last.spot, last))}, ${formatSaved(last.at, new Date())}.`;
}

// `asked` is what they wanted now. The answer may be for something else, and then says so.
function showLast(why: string, last: Last, asked: { hmo: Hmo | null; spot: AskedSpot }) {
  find("#saved-why", HTMLElement).textContent = `${why}.`;
  find("#saved-at", HTMLElement).textContent = `Saved ${formatSaved(last.at, new Date())}.`;
  const other = find("#saved-other", HTMLElement);
  other.hidden = isAnswerTo(last, asked.hmo?.id ?? null, asked.spot);
  other.textContent = `You asked for ${wantedBy(asked.hmo)} near ${nearOf(asked.spot)}. Nothing is saved for that.`;
  const hmo = hmoIn(last);
  fillAsked(hmo, askedNear(hmo, last.spot, last));
  showAnswer({ answer: last.answer, hmo, spot: last.spot, last, at: null });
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
        typed: nearOf(spot),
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
  fillAsked(hmo, spot === "here" ? "my location" : askedNear(hmo, spot));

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
    const wanted = { ...at, except, ...(hmo && hmo !== NO_HMO && { hmo: hmo.id }) };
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

// Beside the HMOs only when the start under them could not say it first.
function noteInHmos() {
  noteHmos(!now.linked && statusOf(now.spot) === "unknown" ? UNKNOWN_PLACE : "");
}

function openSpots() {
  const { spot, why } = now;
  if (!isUnnamed(spot) || !spot.status) openPlaces(why, typed);
  else if (spot.status === "shared")
    openPlaces(`Which ${spot.typed} do you mean?`, typed || spot.typed);
  else
    openPlaces(
      numberIn(spot.slug) === null
        ? `${UNKNOWN_PLACE} Type a place instead.`
        : "We do not know where that hospital is. Type a place instead.",
      typed,
    );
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
