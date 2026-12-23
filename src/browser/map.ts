import type { Point } from "../rules/distance.ts";
import type { NearbyPlace } from "../rules/nearby.ts";
import type { Pin } from "../rules/pins.ts";
import type { Drawn } from "./drawn-map.ts";
import { find, GIVE_UP_MS, keepClear, settle, SLOW_MS } from "./page.ts";

/** The part of the map that is there before the library: its frame, its messages and the choice. */
const page = find("main", HTMLElement);
const offer = find("#to-map", HTMLElement);
const open = find("#show-map", HTMLButtonElement);
const panel = find("#map", HTMLElement);
const text = find("#map-text", HTMLElement);
const again = find("#map-again", HTMLButtonElement);
const close = find("#map-close", HTMLButtonElement);
const me = find("#map-me", HTMLButtonElement);
const card = find("#chosen", HTMLElement);
const list = find("#places", HTMLElement);
const stay = find("#stay", HTMLElement);
/** Before anything is scrolled to, because a change of size is only noticed later. */
const measure = keepClear(panel, "--map");

/** For what comes from us: about 420 KB. The map's own server then has GIVE_UP_MS. */
const LIBRARY_MS = 60_000;

export interface Wanted {
  at: Point;
  you: string;
  /** Those of the list come first, in its order. */
  pins: Pin[];
  card: (place: NearbyPlace) => Node;
}
/**
 * What the history keeps of the chosen place: its number, which is public, and how far down the screen
 * its row is, so that Back and refresh show it again. Null when it has no row to go back to.
 */
export interface Choice {
  place: number;
  top: number | null;
}
let wanted: Wanted | null = null;
let drawing = new AbortController();
let drawn: Drawn | null = null;
let chosen: Pin | null = null;
/** The pin or the row it was chosen with, which gets the focus back. */
let chosenWith: HTMLElement | null = null;
let chosenTop: number | null = null;
/** How far down the page was before the map opened, and right after. */
let scrolled = { before: 0, after: 0 };

const rows = () => [...list.querySelectorAll("li")];
const rowOf = (pin: Pin | null) => (pin?.number ? rows()[pin.number - 1] : undefined);
const isBeside = () => panel.getBoundingClientRect().right <= list.getBoundingClientRect().left;
/** On a small screen the map goes by with the page, and the card stands under it. */
const goesBy = () => !isBeside() && getComputedStyle(panel).position === "relative";
/** Under what stays at the top of the screen, if that is there. */
const top = () => Math.max(0, isBeside() ? 0 : stay.getBoundingClientRect().bottom);
const topOf = (one: Element) => one.getBoundingClientRect().top;
const headingOf = (within: Element) => find("h3", HTMLElement, within);

/** On a small screen, choosing a row leaves it for the card. This goes back to it. */
function toChosenRow() {
  const row = rowOf(chosen);
  if (!row || chosenTop === null || !goesBy()) return;
  card.hidden = true;
  scrollBy(0, topOf(row) - chosenTop);
  row.scrollIntoView({ block: "nearest" });
}

/**
 * Makes a change that moves the rows, and then puts the one where the person is back in its place:
 * the chosen one, or else the first in view. The styles keep a row clear of a map that is above it.
 */
function inPlace(change: () => void) {
  toChosenRow();
  const above = [stay, panel].map((one) => one.getBoundingClientRect());
  const start = list.getBoundingClientRect().left;
  // What stands beside the list covers none of it.
  const covered = Math.max(0, ...above.map(({ right, bottom }) => (right > start ? bottom : 0)));
  const inView = rows().filter((row) => topOf(row) >= covered && topOf(row) < innerHeight);
  const picked = rowOf(chosen);
  const row = picked && inView.includes(picked) ? picked : (inView[0] ?? picked);
  const before = row ? topOf(row) : 0;
  change();
  measure();
  settle();
  if (!row) return null;
  scrollBy(0, topOf(row) - before);
  // Only the chosen one moves for its buttons. The others stay where they are, as long as they show.
  (row === picked ? row : headingOf(row)).scrollIntoView({ block: "nearest" });
  return row;
}

/** Where the map goes by with the page, the card stands under it, and both must be seen. */
function showChosen() {
  if (!goesBy()) rowOf(chosen)?.scrollIntoView({ block: "nearest" });
  else card.scrollIntoView({ block: card.offsetHeight < innerHeight ? "end" : "start" });
}

function setChosen(pin: Pin | null) {
  chosen = pin;
  for (const row of rows())
    find(".num", HTMLButtonElement, row).ariaCurrent = String(row === rowOf(pin));
  const place = find("#chosen-place", HTMLElement);
  place.replaceChildren(...(pin && wanted ? [wanted.card(pin.place)] : []));
  if (pin) {
    // In the row it is a button. Here it only says which pin this is.
    const number = document.createElement("span");
    number.className = pin.number ? "num" : "num er";
    number.textContent = pin.number ? String(pin.number) : pin.isEr ? "ER" : "";
    find(".num", HTMLElement, place).replaceWith(number);
  }
  card.classList.toggle("er", Boolean(pin?.isEr));
  card.hidden = !pin;
  measure();
  drawn?.mark();
}

let keep: (choice: Choice | null) => void;

function choose(pin: Pin, from: HTMLElement) {
  const row = rowOf(pin);
  const before = row?.contains(from) ? topOf(row) : null;
  chosenWith = from;
  setChosen(pin);
  showChosen();
  chosenTop = row && !goesBy() ? topOf(row) : before;
  keep({ place: pin.place.id, top: chosenTop });
  drawn?.frame("slide");
  headingOf(card).focus({ preventScroll: true });
}

function unchoose() {
  toChosenRow();
  setChosen(null);
  // The card may have pushed the buttons of the map behind what stays above it.
  if (goesBy() && chosenTop === null) panel.scrollIntoView({ block: "nearest" });
  keep(null);
  chosenWith?.focus({ preventScroll: true });
}

/** As it was before the person went to another page, or refreshed this one. */
function chooseAgain({ place, top }: Choice) {
  const pin = wanted?.pins.find((one) => one.place.id === place);
  if (!pin) return;
  const row = rowOf(pin);
  chosenWith = row ? find(".num", HTMLButtonElement, row) : null;
  chosenTop = top;
  setChosen(pin);
  if (row && top !== null && !goesBy()) scrollBy(0, topOf(row) - top);
  showChosen();
}

/** The rows then have their own buttons again, so nothing needs to be chosen. */
function fail() {
  drawing.abort();
  drawn = null;
  const focused = document.activeElement;
  const lost = card.contains(focused)
    ? (rowOf(chosen) ?? panel)
    : rows().find((row) => row.contains(focused));
  inPlace(() => {
    setChosen(null);
    page.classList.add("map-failed");
    text.textContent = "The map did not load. The list still works.";
    again.hidden = false;
  });
  // What had the focus is gone.
  if (lost) (lost === panel ? panel : headingOf(lost)).focus({ preventScroll: true });
}

async function draw({ at, you, pins }: Wanted) {
  const mine = (drawing = new AbortController());
  const { signal } = mine;
  const start = () => {
    page.classList.remove("map-failed");
    again.hidden = true;
    text.textContent = "Loading the map";
  };
  if (page.classList.contains("map-failed")) inPlace(start);
  else start();
  const slow = setTimeout(() => {
    text.textContent = "Still loading the map. The list works without it.";
  }, SLOW_MS);
  const giveUp = () => {
    mine.abort();
  };
  let limit = setTimeout(giveUp, LIBRARY_MS);
  const load = async () => {
    const { prepare, drawMap } = await import("./drawn-map.ts");
    await prepare();
    clearTimeout(limit);
    limit = setTimeout(giveUp, GIVE_UP_MS);
    const [box, foot] = [find("#map-box", HTMLElement), find(".map-foot", HTMLElement)];
    const on = {
      box,
      foot,
      buttons: [close, me],
      at,
      you,
      pins,
      top,
      chosen: () => chosen,
      choose,
    };
    return drawMap(on, signal);
  };
  try {
    const done = await Promise.race([
      load(),
      new Promise<never>((_, stop) => {
        signal.addEventListener("abort", () => {
          stop(new Error("The map was closed or took too long"));
        });
      }),
    ]);
    text.textContent = "";
    drawn = done;
    drawn.mark();
    drawn.frame("jump");
  } catch {
    if (mine === drawing && wanted) fail();
  } finally {
    clearTimeout(slow);
    clearTimeout(limit);
  }
}

export function openMap(next: Wanted, choice: Choice | null) {
  wanted = next;
  const before = scrollY;
  page.classList.add("with-map");
  offer.hidden = true;
  panel.hidden = false;
  for (const [i, row] of rows().entries()) {
    const button = find(".num", HTMLButtonElement, row);
    const pin = next.pins[i];
    if (!pin) continue;
    button.textContent = String(pin.number);
    button.ariaLabel = `${pin.number}. Show ${pin.place.name} on the map`;
    button.onclick = () => {
      choose(pin, button);
    };
  }
  measure();
  // On a phone, the nearest ER stays in view above the map, as far as all of the map fits too.
  if (!isBeside())
    (getComputedStyle(stay).position === "sticky"
      ? page
      : find("#risk", HTMLElement)
    ).scrollIntoView();
  panel.scrollIntoView({ block: "nearest" });
  scrolled = { before, after: scrollY };
  if (choice) chooseAgain(choice);
  settle();
  (chosen ? headingOf(card) : panel).focus({ preventScroll: true });
  void draw(next);
}

/** Leaves the person at the place in the list where they are. */
export function closeMap() {
  if (!wanted) return;
  const { before, after } = scrolled;
  const isUntouched = !rowOf(chosen) && scrollY === after;
  wanted = null;
  drawing.abort();
  drawn = null;
  const row = inPlace(() => {
    setChosen(null);
    page.classList.remove("with-map", "map-failed");
    panel.hidden = true;
    offer.hidden = false;
  });
  if (isUntouched) scrollTo(0, before);
  (isUntouched || !row ? open : headingOf(row)).focus({ preventScroll: true });
}

export function prepareMap(on: {
  open: () => void;
  close: () => void;
  keep: (choice: Choice | null) => void;
}) {
  keep = on.keep;
  open.addEventListener("click", on.open);
  close.addEventListener("click", on.close);
  me.addEventListener("click", () => {
    drawn?.frame("slide");
  });
  find("#unchoose", HTMLButtonElement).addEventListener("click", unchoose);
  matchMedia("(orientation: landscape)").addEventListener("change", () => {
    if (chosen) showChosen();
  });
  again.addEventListener("click", () => {
    if (!wanted) return;
    void draw(wanted);
    panel.focus({ preventScroll: true });
  });
}
