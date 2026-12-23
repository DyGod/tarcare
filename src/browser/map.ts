import type { Point } from "../rules/distance.ts";
import type { NearbyPlace } from "../rules/nearby.ts";
import type { Pin } from "../rules/pins.ts";
import { find, GIVE_UP_MS, settle, SLOW_MS } from "./page.ts";

/** The part of the map that is there before the library: its frame, its messages and the choice. */
const page = find("main", HTMLElement);
const offer = find("#to-map", HTMLElement);
const open = find("#show-map", HTMLButtonElement);
const panel = find("#map", HTMLElement);
const text = find("#map-text", HTMLElement);
const again = find("#map-again", HTMLButtonElement);
const card = find("#chosen", HTMLElement);
const list = find("#places", HTMLElement);

/** For what comes from us: about 420 KB. The map's own server then has GIVE_UP_MS. */
const LIBRARY_MS = 60_000;

export interface Wanted {
  at: Point;
  you: string;
  /** Those of the list come first, in its order. */
  pins: Pin[];
  card: (place: NearbyPlace) => Node;
}
let wanted: Wanted | null = null;
let drawing = new AbortController();
let mark: ((pin: Pin | null) => void) | null = null;
let chosen: Pin | null = null;
/** The pin or the row it was chosen with, which gets the focus back. */
let chosenWith: HTMLElement | null = null;
/** How far down the page was before the map opened, and right after. */
let scrolled = { before: 0, after: 0 };

const rows = () => [...list.querySelectorAll("li")];
const rowOf = (pin: Pin | null) => (pin?.number ? rows()[pin.number - 1] : undefined);
const isBeside = () => panel.getBoundingClientRect().right <= list.getBoundingClientRect().left;
const headingOf = (within: Element) => find("h3", HTMLElement, within);

/**
 * Makes a change that moves the rows, and then puts the one where the person is back in its place:
 * the chosen one, or else the first in view. The styles keep a row clear of a map that is above it.
 */
function inPlace(change: () => void) {
  const top = (row: Element) => row.getBoundingClientRect().top;
  const covered = isBeside() ? 0 : panel.getBoundingClientRect().bottom;
  const inView = rows().filter((row) => top(row) >= covered && top(row) < innerHeight);
  const picked = rowOf(chosen);
  const row = picked && inView.includes(picked) ? picked : (inView[0] ?? picked);
  const before = row ? top(row) : 0;
  change();
  settle();
  if (!row) return null;
  scrollBy(0, top(row) - before);
  row.scrollIntoView({ block: "nearest" });
  return row;
}

/** Where the map goes by with the page, the card stands under it, and both must be seen. */
function showChosen() {
  const isBelow = !isBeside() && getComputedStyle(panel).position === "relative";
  if (!isBelow) rowOf(chosen)?.scrollIntoView({ block: "nearest" });
  else card.scrollIntoView({ block: card.offsetHeight < innerHeight ? "end" : "start" });
}

function choose(pin: Pin | null, from: HTMLElement | null = null) {
  chosen = pin;
  chosenWith = from;
  for (const row of rows())
    find(".num", HTMLButtonElement, row).ariaCurrent = String(row === rowOf(pin));
  find("#chosen-place", HTMLElement).replaceChildren(
    ...(pin && wanted ? [wanted.card(pin.place)] : []),
  );
  card.hidden = !pin;
  mark?.(pin);
  if (!pin) return;
  showChosen();
  headingOf(card).focus({ preventScroll: true });
}

/** The rows then have their own buttons again, so nothing needs to be chosen. */
function fail() {
  drawing.abort();
  mark = null;
  const focused = document.activeElement;
  const lost = card.contains(focused)
    ? (rowOf(chosen) ?? panel)
    : rows().find((row) => row.contains(focused));
  inPlace(() => {
    choose(null);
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
    return drawMap({ box, foot, at, you, pins, choose }, signal);
  };
  try {
    const drawn = await Promise.race([
      load(),
      new Promise<never>((_, stop) => {
        signal.addEventListener("abort", () => {
          stop(new Error("The map was closed or took too long"));
        });
      }),
    ]);
    text.textContent = "";
    mark = drawn;
    mark(chosen);
  } catch {
    if (mine === drawing && wanted) fail();
  } finally {
    clearTimeout(slow);
    clearTimeout(limit);
  }
}

export function openMap(next: Wanted) {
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
  // On a phone, the nearest ER stays in view above the map, as far as all of the map fits too.
  if (!isBeside()) find("#risk", HTMLElement).scrollIntoView();
  panel.scrollIntoView({ block: "nearest" });
  scrolled = { before, after: scrollY };
  settle();
  panel.focus({ preventScroll: true });
  void draw(next);
}

/** Leaves the person at the place in the list where they are. */
export function closeMap() {
  if (!wanted) return;
  const { before, after } = scrolled;
  const isUntouched = !rowOf(chosen) && scrollY === after;
  wanted = null;
  drawing.abort();
  mark = null;
  const row = inPlace(() => {
    choose(null);
    page.classList.remove("with-map", "map-failed");
    panel.hidden = true;
    offer.hidden = false;
  });
  if (isUntouched) scrollTo(0, before);
  (isUntouched || !row ? open : headingOf(row)).focus({ preventScroll: true });
}

export function prepareMap(on: { open: () => void; close: () => void }) {
  open.addEventListener("click", on.open);
  find("#map-close", HTMLButtonElement).addEventListener("click", on.close);
  find("#unchoose", HTMLButtonElement).addEventListener("click", () => {
    const back = chosenWith;
    choose(null);
    back?.focus({ preventScroll: true });
  });
  matchMedia("(orientation: landscape)").addEventListener("change", () => {
    if (chosen) showChosen();
  });
  again.addEventListener("click", () => {
    if (!wanted) return;
    void draw(wanted);
    panel.focus({ preventScroll: true });
  });
}
