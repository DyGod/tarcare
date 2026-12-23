import type { Point } from "../rules/distance.ts";
import { formatKm } from "../rules/distance.ts";
import { hmoOf, type Hmo } from "../rules/hmos.ts";
import { formatSaved, isAnswerTo, toLast, type Last, type Named } from "../rules/last.ts";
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
import { isSpot, type Spot } from "../rules/spots.ts";
import {
  ask,
  cutOff,
  faultOf,
  find,
  GIVE_UP_MS,
  isNewVisit,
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
  /** Both sheets open over the start. */
  step: "start" | "hmo" | "spot" | "near";
  hmo: string | null;
  spot: Spot | "here" | null;
  /** They want only the nearest ER, so no HMO is asked for. */
  er: boolean;
  /** Why a place must be typed. */
  why: string;
}
let now: Step = { step: "start", hmo: savedHmo(), spot: null, er: false, why: "" };

function readStep(state: unknown): Step | null {
  if (!isObject(state)) return null;
  const { step, why } = state;
  if (step !== "start" && step !== "hmo" && step !== "spot" && step !== "near") return null;
  const hmo = hmoOf(state.hmo)?.id ?? savedHmo();
  const spot = state.spot === "here" || isSpot(state.spot) ? state.spot : null;
  return { step, hmo, spot, er: state.er === true, why: typeof why === "string" ? why : "" };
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
const waitType = find("#wait-type", HTMLElement);
const savedBox = find("#saved", HTMLElement);
const riskBox = find("#risk", HTMLElement);
const closerBox = find("#closer", HTMLElement);
const list = find("#places", HTMLElement);
const placeTemplate = find("#place", HTMLTemplateElement);

/** Without an HMO, only the nearest ER is shown. `last` is there when this is a saved answer. */
interface Shown {
  answer: FoundNearby;
  hmo: Hmo | null;
  spot: Named;
  last: Last | null;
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
  find("#perch", HTMLElement).hidden = name === "results";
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
  fill("#my-place", now.spot === "here" ? "My location" : now.spot?.name);
}

function fillWays(within: ParentNode, place: NearbyPlace) {
  const directions = find("[data-directions]", HTMLAnchorElement, within);
  directions.href = `https://www.google.com/maps/dir/?api=1&destination=${place.lat}%2C${place.lon}`;
  directions.ariaLabel = `Directions to ${place.name}`;
  const call = find("[data-call]", HTMLAnchorElement, within);
  const phone = find("[data-phone]", HTMLElement, within);
  phone.textContent = place.phone?.show ?? "";
  find("[data-no-phone]", HTMLElement, within).hidden = Boolean(place.phone);
  call.hidden = !place.phone;
  if (!place.phone) return;
  call.href = `tel:${place.phone.dial}`;
  call.ariaLabel = `Call ${place.name}, ${place.phone.show}`;
}

function rowFor(place: NearbyPlace, isEr: boolean, hmo: Hmo | null) {
  const row = document.importNode(placeTemplate.content, true);
  find("h3", HTMLElement, row).textContent = place.name;
  find("[data-er]", HTMLElement, row).hidden = !isEr;
  find("[data-km]", HTMLElement, row).textContent = formatKm(place.km);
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
  fillWays(row, place);
  return row;
}

const nameAndKm = ({ name, km }: NearbyPlace) => `${name}, ${formatKm(km)}`;

/** They may be somewhere else by now, so an old answer is never "near you". */
const nearOf = (spot: Named, last: Last | null = null) =>
  spot !== "here" ? spot.name : last ? "where you were" : "you";

function fillAsked(hmo: Hmo | null, near: string) {
  drawCard(asked, hmo);
  find("svg", SVGElement, asked).toggleAttribute("hidden", !hmo);
  find("#asked-hmo", HTMLElement).textContent = hmo?.name ?? "Nearest ER";
  find("#asked-near", HTMLElement).textContent = `near ${near}`;
}

/** Fills what stands beside the list: the nearest ER, and a closer infirmary when the ER is far. */
function fillNotices({ answer: { er, infirmary }, hmo, spot, last }: Shown, shown: NearbyPlace[]) {
  const pinned = isPinned(er, shown);
  const from = last && spot === "here" ? " from where you were" : "";
  fillWays(riskBox, er);
  find(".ways", HTMLElement, riskBox).hidden = !pinned;
  find("[data-phone]", HTMLElement, riskBox).hidden = !pinned;
  // On its own, the ER comes straight after the advice, so its name is not said twice.
  find("[data-near]", HTMLElement, riskBox).textContent = hmo
    ? `${nameAndKm(er)}${from}${pinned ? "" : ", marked ER in the list"}.`
    : "";
  if (hmo) side.append(closerBox);
  else list.after(closerBox);
  if (!infirmary) return;
  fillWays(closerBox, infirmary);
  find("[data-near]", HTMLElement, closerBox).textContent = nameAndKm(infirmary) + from;
}

function titleFor({ hmo, spot, last }: Shown, isUnlisted: boolean) {
  const near = nearOf(spot, last);
  if (hmo && isUnlisted)
    return `No ${hmo.name} hospital confirmed near ${near}${last ? "" : " yet"}`;
  // A saved answer may be for something else than what was asked now, so it says what it is for.
  return last ? `${hmo?.name ?? "Nearest ER"} near ${near}` : `Near ${near}`;
}

function noteFor({ spot, last }: Shown, isUnlisted: boolean) {
  const old = last && spot === "here" ? "Distances are from where you were then." : "";
  if (isUnlisted) return `These are the nearest. Call and ask before you go. ${old}`.trim();
  return spot === "here" ? old : spot.area;
}

function showAnswer(shown: Shown) {
  const { answer, hmo, spot, last } = shown;
  if (hmo && !answer.places.length) {
    fillNotices(shown, []);
    showProblem(
      `Nothing within ${REACH_KM} km`,
      `We have no hospital on our list near ${nearOf(spot, last)}. The nearest ER is ${formatKm(answer.er.km)} away in a straight line. Some hospitals are still missing from our list.`,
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
  find("#results-top", HTMLElement).classList.toggle("unseen", !hmo && !last);
  find("#about-hmo", HTMLElement).hidden = !hmo;
  find("#more-may", HTMLElement).hidden = isUnlisted;
  fillNotices(shown, places);
  screens.results.classList.toggle("er", !hmo);
  list.replaceChildren(...places.map((place) => rowFor(place, place.id === answer.er.id, hmo)));
  show("results", shown);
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

/** No new answer came. `spot` is null when they could not name a place. */
function showFault(fault: unknown, hmo: Hmo | null, spot: Named | null) {
  const { title, text } = faultOf(fault);
  const last = savedLast();
  if (!last) {
    showProblem(title, text, "again");
    return;
  }
  find("#saved-why", HTMLElement).textContent = `${title}.`;
  find("#saved-at", HTMLElement).textContent = `Saved ${formatSaved(last.at, new Date())}.`;
  const other = find("#saved-other", HTMLElement);
  other.hidden = isAnswerTo(last, hmo?.id ?? null, spot);
  other.textContent = `You asked for ${hmo?.name ?? "the nearest ER"}${spot ? ` near ${nearOf(spot)}` : ""}. Nothing is saved for that.`;
  // Someone who wants only the nearest ER gets the one in the last answer, whatever that was for.
  const shown = { answer: last.answer, hmo: hmo && hmoOf(last.hmo), spot: last.spot, last };
  fillAsked(shown.hmo, nearOf(shown.spot, last));
  showAnswer(shown);
}

/** Goes up with every new search or step, so a late answer to an old one is dropped. */
let latest = 0;

async function search(hmo: Hmo | null, spot: Spot | "here") {
  const mine = ++latest;
  const stale = () => mine !== latest;
  /** Says what is happening, and offers another way when it takes long. */
  const wait = (text: string, slowText: string, canType: boolean) => {
    waitTitle.textContent = text;
    waitMaps.hidden = waitType.hidden = true;
    return setTimeout(() => {
      if (stale()) return;
      waitTitle.textContent = slowText;
      waitMaps.hidden = false;
      waitType.hidden = !canType;
    }, SLOW_MS);
  };
  fillAsked(hmo, spot === "here" ? "my location" : spot.name);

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
      // Without a signal, typing a place would not work either.
      const fault = await cutOff();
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
    const answer = await ask("/api/nearby", { ...at, ...(hmo && { hmo: hmo.id }) }, isNearbyAnswer);
    if (stale()) return;
    if (answer.covered) {
      saveLast(toLast(hmo?.id ?? null, spot, answer, new Date()));
      showAnswer({ answer, hmo, spot, last: null });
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

/** Shows the step the person is on. */
function follow() {
  closeHmos();
  closePlaces();
  const hmo = hmoOf(now.hmo);
  if (now.step === "near" && (hmo || now.er) && now.spot) {
    void search(now.er ? null : hmo, now.spot);
    return;
  }
  latest += 1;
  fillForm();
  if (screens.start.hidden) show("start");
  if (now.step === "hmo") openHmos();
  if (now.step === "spot") openPlaces(now.why);
}

function go(change: Partial<Step>, how: "pushState" | "replaceState") {
  now = { ...now, why: "", ...change };
  history[how](now, "");
  follow();
}

/** Asks for whatever is still missing, then shows the hospitals or the nearest ER. */
function goOn(how: "pushState" | "replaceState") {
  go({ step: !now.hmo && !now.er ? "hmo" : !now.spot ? "spot" : "near" }, how);
}

/** For when the current screen is of no more use. Back then leads to the start. */
function typeInstead(why = "") {
  go({ step: "spot", spot: null, why }, "replaceState");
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
onClick("#asked", back);
onClick("#wait-type", () => {
  typeInstead("We have not found you yet. Type a place instead.");
});
onClick("#elsewhere", typeInstead);
onClick("#again", follow);
onClick("#saved-again", follow);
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
    show: (fault) => {
      closePlaces();
      showFault(fault, now.er ? null : hmoOf(now.hmo ?? savedLast()?.hmo), null);
    },
  },
});
onClick("#where-locate", () => {
  choosePlace("here");
});

addEventListener("popstate", ({ state }) => {
  const step = readStep(state);
  if (step && step.step !== "start") now = step;
  else {
    // The start shows the newest answers, not the ones it was left with. Only looking for an ER
    // from here does not replace a place that was typed before.
    const typed = now.er && (now.spot === null || now.spot === "here") ? step?.spot : null;
    now = { ...now, step: "start", spot: typed ?? now.spot, er: false, why: "" };
    history.replaceState(now, "");
  }
  follow();
  // After a refresh, a closed sheet has no button to give the focus back to.
  if (now.step === "start" && document.activeElement === document.body) focusTitle("start");
});

/** A refresh lands on the same step. A new visit may already have both answers. */
async function start() {
  const step = isNewVisit() ? null : readStep(history.state);
  go(step ?? {}, "replaceState");
  started();
  if (step || !now.hmo || !(await isLocationAllowed())) return;
  // By now the person may have tapped something themselves.
  if (now.step === "start" && !now.spot) go({ step: "near", spot: "here" }, "pushState");
}
void start();
