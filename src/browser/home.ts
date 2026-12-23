import type { Point } from "../rules/distance.ts";
import { formatKm } from "../rules/distance.ts";
import { isNearbyAnswer, isObject, kindLabel, type NearbyPlace } from "../rules/nearby.ts";
import { isSpot, type Spot } from "../rules/spots.ts";
import { ask, find, GIVE_UP_MS, ServerFault, SLOW_MS } from "./page.ts";
import { closeSheet, openSheet, prepareSheet } from "./where.ts";

/**
 * Where the person is in the page. It is kept in the browser's history and never in the address, so
 * Back and refresh work. A position from the phone is not kept, so a refresh asks for it again.
 */
type Step = { step: "near"; spot: Spot | null } | { step: "type"; why: string } | null;

function readStep(state: unknown): Step {
  if (!isObject(state)) return null;
  const { step, spot, why } = state;
  if (step === "near") return { step, spot: isSpot(spot) ? spot : null };
  return step === "type" ? { step, why: typeof why === "string" ? why : "" } : null;
}

const screens = {
  start: find("#start", HTMLElement),
  wait: find("#wait", HTMLElement),
  problem: find("#problem", HTMLElement),
  results: find("#results", HTMLElement),
};
const waitTitle = find("#wait-title", HTMLElement);
const waitMaps = find("#wait-maps", HTMLElement);
const waitType = find("#wait-type", HTMLElement);
const list = find("#places", HTMLElement);
const placeTemplate = find("#place", HTMLTemplateElement);

function show(name: keyof typeof screens) {
  for (const [key, screen] of Object.entries(screens)) screen.hidden = key !== name;
  find("#perch", HTMLElement).hidden = name === "results";
  document.body.classList.toggle("looking", name === "wait");
  scrollTo(0, 0);
  focusTitle();
}
const focusTitle = () => {
  find("main section:not([hidden]) h2", HTMLElement).focus({ preventScroll: true });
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

function rowFor(place: NearbyPlace) {
  const row = document.importNode(placeTemplate.content, true);
  find("h3", HTMLElement, row).textContent = place.name;
  find("[data-km]", HTMLElement, row).textContent = formatKm(place.km);
  find("[data-kind]", HTMLElement, row).textContent = kindLabel(place);
  find("[data-town]", HTMLElement, row).textContent = place.town;
  const directions = find("[data-directions]", HTMLAnchorElement, row);
  directions.href = `https://www.google.com/maps/dir/?api=1&destination=${place.lat}%2C${place.lon}`;
  directions.ariaLabel = `Directions to ${place.name}`;
  const call = find("[data-call]", HTMLAnchorElement, row);
  if (place.phone) {
    call.href = `tel:${place.phone.dial}`;
    call.ariaLabel = `Call ${place.name}, ${place.phone.show}`;
  } else call.remove();
  return row;
}

/** Trying again only helps when the answer could change. Otherwise another place might. */
function showProblem(title: string, text: string, next: "again" | "elsewhere") {
  find("#problem-title", HTMLElement).textContent = title;
  find("#problem-text", HTMLElement).textContent = text;
  find("#again", HTMLElement).hidden = next !== "again";
  find("#elsewhere", HTMLElement).hidden = next !== "elsewhere";
  show("problem");
}

/** Goes up with every new search or step back, so a late answer to an old one is dropped. */
let latest = 0;
/** The step whose screen is showing, so that closing the sheet does not ask again for it. */
let showing = JSON.stringify(null);

function showStart() {
  latest += 1;
  showing = JSON.stringify(null);
  show("start");
}

/** For when the current screen is of no more use. Back then leads to the start. */
function typeInstead(why = "") {
  history.replaceState({ step: "type", why } satisfies Step, "");
  showStart();
  openSheet(why);
}

async function search(spot: Spot | null) {
  const mine = ++latest;
  const stale = () => mine !== latest;
  showing = JSON.stringify({ step: "near", spot } satisfies Step);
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

  let at: Point;
  if (spot) at = { lat: spot.lat, lon: spot.lon };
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
      if (stale()) return;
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
  if (spot) show("wait");
  try {
    const { covered, places } = await ask("/api/nearby", at, isNearbyAnswer);
    if (stale()) return;
    if (!covered)
      showProblem(
        "We are not there yet",
        "TarCare does not cover this area yet. It covers Luzon, Cebu and Davao.",
        "elsewhere",
      );
    else if (!places.length)
      showProblem(
        "Nothing within 50 km",
        `We have no hospital on our list near ${spot ? spot.name : "you"}.`,
        "elsewhere",
      );
    else {
      find("#results-title", HTMLElement).textContent = spot
        ? `Near ${spot.name}`
        : "Nearest to you";
      const area = find("#results-area", HTMLElement);
      area.textContent = spot?.area ?? "";
      area.hidden = !spot;
      list.replaceChildren(...places.map(rowFor));
      show("results");
    }
  } catch (error) {
    if (stale()) return;
    if (error instanceof ServerFault)
      showProblem(
        "Something went wrong",
        "The problem is ours. Try again, or search Google Maps.",
        "again",
      );
    else showProblem("No connection", "Check your signal, then try again.", "again");
  } finally {
    clearTimeout(slow);
  }
}

function follow() {
  const step = readStep(history.state);
  if (step?.step === "type") {
    openSheet(step.why);
    return;
  }
  closeSheet();
  if (JSON.stringify(step) === showing) {
    // After a refresh, the sheet has no button to give the focus back to.
    if (document.activeElement === document.body) focusTitle();
  } else if (step) void search(step.spot);
  else showStart();
}

function onClick(selector: string, act: () => void) {
  find(selector, HTMLButtonElement).addEventListener("click", act);
}
const goType = () => {
  history.pushState({ step: "type", why: "" } satisfies Step, "");
  openSheet();
};
onClick("#type", goType);
onClick("#change", goType);
onClick("#elsewhere", () => {
  typeInstead();
});
onClick("#wait-type", () => {
  typeInstead();
});
onClick("#locate", () => {
  history.pushState({ step: "near", spot: null } satisfies Step, "");
  void search(null);
});
onClick("#again", () => {
  const step = readStep(history.state);
  void search(step?.step === "near" ? step.spot : null);
});
onClick("#back", () => {
  history.back();
});

/** The sheet's own step gives way, so Back from the list does not open it again. */
function searchFromSheet(spot: Spot | null) {
  history.replaceState({ step: "near", spot } satisfies Step, "");
  closeSheet();
  void search(spot);
}
onClick("#where-locate", () => {
  searchFromSheet(null);
});
prepareSheet({
  choose: searchFromSheet,
  leave: () => {
    history.back();
  },
});
addEventListener("popstate", follow);
// A refresh lands on the same step.
if (readStep(history.state)) follow();
