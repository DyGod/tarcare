import type { Point } from "../rules/distance.ts";
import { formatKm } from "../rules/distance.ts";
import { isNearbyAnswer, kindLabel, type NearbyAnswer, type NearbyPlace } from "../rules/nearby.ts";

const SLOW_MS = 5_000;
const GIVE_UP_MS = 15_000;

function find<T extends Element>(
  selector: string,
  kind: new () => T,
  within: ParentNode = document,
) {
  const found = within.querySelector(selector);
  if (!(found instanceof kind)) throw new Error(`The page has no ${selector}`);
  return found;
}
const screens = {
  start: find("#start", HTMLElement),
  wait: find("#wait", HTMLElement),
  problem: find("#problem", HTMLElement),
  results: find("#results", HTMLElement),
};
const waitTitle = find("#wait-title", HTMLElement);
const waitMaps = find("#wait-maps", HTMLElement);
const list = find("#places", HTMLElement);
const placeTemplate = find("#place", HTMLTemplateElement);

function show(name: keyof typeof screens) {
  for (const [key, screen] of Object.entries(screens)) screen.hidden = key !== name;
  find("#perch", HTMLElement).hidden = name === "results";
  document.body.classList.toggle("looking", name === "wait");
  scrollTo(0, 0);
  if (name !== "wait") find("h2", HTMLElement, screens[name]).focus({ preventScroll: true });
}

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

async function askNearby(at: Point): Promise<NearbyAnswer> {
  const response = await fetch("/api/nearby", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(at),
    signal: AbortSignal.timeout(GIVE_UP_MS),
  });
  const answer: unknown = await response.json();
  if (!response.ok || !isNearbyAnswer(answer)) throw new Error("The answer could not be read");
  return answer;
}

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

function showProblem(title: string, text: string) {
  find("#problem-title", HTMLElement).textContent = title;
  find("#problem-text", HTMLElement).textContent = text;
  show("problem");
}

/** Goes up with every new search or step back, so a late answer to an old one is dropped. */
let latest = 0;

async function search() {
  const mine = ++latest;
  const stale = () => mine !== latest;
  waitTitle.textContent = "Finding you";
  waitMaps.hidden = true;
  show("wait");

  let at: Point;
  try {
    at = await locate();
  } catch (error) {
    if (stale()) return;
    const refused =
      error instanceof Error && error.cause === GeolocationPositionError.PERMISSION_DENIED;
    if (refused)
      showProblem(
        "Location is off",
        "Turn on location for this site and try again, or search Google Maps.",
      );
    else showProblem("We could not find you", "Try again, or search Google Maps.");
    return;
  }
  if (stale()) return;

  waitTitle.textContent = "Finding hospitals";
  const slow = setTimeout(() => {
    if (stale()) return;
    waitTitle.textContent = "Still looking. Your signal may be slow.";
    waitMaps.hidden = false;
  }, SLOW_MS);
  try {
    const { covered, places } = await askNearby(at);
    if (stale()) return;
    if (!covered) {
      showProblem(
        "We are not there yet",
        "TarCare does not cover this area yet. It covers Luzon, Cebu and Davao.",
      );
      return;
    }
    list.replaceChildren(...places.map(rowFor));
    show("results");
  } catch {
    if (!stale()) showProblem("No connection", "Check your signal, then try again.");
  } finally {
    clearTimeout(slow);
  }
}

const isSearching = (state: unknown) =>
  typeof state === "object" && state !== null && "step" in state && state.step === "near";
function followHistory() {
  if (isSearching(history.state)) void search();
  else {
    latest += 1;
    show("start");
  }
}

find("#locate", HTMLButtonElement).addEventListener("click", () => {
  history.pushState({ step: "near" }, "");
  void search();
});
find("#again", HTMLButtonElement).addEventListener("click", () => void search());
find("#back", HTMLButtonElement).addEventListener("click", () => {
  history.back();
});
addEventListener("popstate", followHistory);
// A refresh lands on the same step.
if (isSearching(history.state)) void search();
