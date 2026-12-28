import type { Point } from "../rules/distance.ts";
import type { NearbyPlace } from "../rules/nearby.ts";
import type { Pin } from "../rules/pins.ts";
import type { Drawn } from "./drawn-map.ts";
import { bringToTop, prepareDrawer, rowInView, setDrawer, toListTop } from "./drawer.ts";
import { find, keepClear, settle, SLOW_MS } from "./page.ts";

// The part of the map that is there before the library: its frame, its messages and the choice.
const page = find("main", HTMLElement);
const offer = find("#to-map", HTMLElement);
const open = find("#show-map", HTMLButtonElement);
const panel = find("#map", HTMLElement);
const text = find("#map-text", HTMLElement);
const again = find("#map-again", HTMLButtonElement);
const close = find("#map-close", HTMLButtonElement);
const me = find("#map-me", HTMLButtonElement);
const card = find("#chosen", HTMLElement);
const closer = find("#closer", HTMLElement);
const list = find("#places", HTMLElement);
const drawer = find("#results", HTMLElement);
// Before anything is scrolled to, because a change of size is only noticed later.
const measure = keepClear(find("#stay", HTMLElement));

// For what comes from us: about 420 KB. drawMap() has its own limit for the map's server.
const LIBRARY_MS = 60_000;

export interface Wanted {
  at: Point;
  you: string;
  // Those of the list come first, in its order.
  pins: Pin[];
  card: (place: NearbyPlace) => Node;
}
let wanted: Wanted | null = null;
let last: Wanted | null = null;
let drawing = new AbortController();
let drawn: Drawn | null = null;
let chosen: Pin | null = null;
// The pin or the row it was chosen with, which gets the focus back.
let chosenWith: HTMLElement | null = null;
// How far down the page was before the map opened.
let before = 0;

const rows = () => [...list.querySelectorAll("li")];
const rowOf = (pin: Pin | null) => (pin?.number ? rows()[pin.number - 1] : undefined);
const headingOf = (within: Element) => find("h3", HTMLElement, within);

// Beside the map, all of a row chooses its hospital, and the name on the card is the link to its page.
function linkNames(isLinked: boolean) {
  for (const link of list.querySelectorAll<HTMLAnchorElement>("[data-page]")) {
    const page = link.getAttribute("href") ?? link.dataset.page;
    if (!page) continue;
    link.dataset.page = page;
    if (isLinked) link.href = page;
    else link.removeAttribute("href");
  }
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
  setDrawer(false);
  drawn?.choose();
}

// The history keeps only the number of the chosen place, which is public.
let keep: (place: number | null) => void;

function choose(pin: Pin, from: HTMLElement) {
  chosenWith = from;
  setChosen(pin);
  keep(pin.place.id);
  headingOf(card).focus({ preventScroll: true });
  // The card can stand where the pin or the row was.
  settle();
}

function unchoose() {
  setChosen(null);
  keep(null);
  // The list goes to a row that is out of view. The map must not move for a pin.
  chosenWith?.focus({ preventScroll: !list.contains(chosenWith) });
}

function chooseAgain(place: number) {
  const pin = wanted?.pins.find((one) => one.place.id === place);
  if (!pin) return;
  const row = rowOf(pin);
  chosenWith = row ? find(".num", HTMLButtonElement, row) : null;
  setChosen(pin);
}

// The rows then have their own buttons again, so nothing needs to be chosen.
function fail() {
  drawing.abort();
  drawn = null;
  const focused = document.activeElement;
  const lost = card.contains(focused)
    ? (rowOf(chosen) ?? panel)
    : rows().find((row) => row.contains(focused));
  const row = rowInView();
  page.classList.add("map-failed");
  linkNames(true);
  text.textContent = "The map did not load. The list still works.";
  again.hidden = false;
  setChosen(null);
  if (row) bringToTop(row);
  settle();
  // What had the focus is gone.
  if (lost) (lost === panel ? panel : headingOf(lost)).focus({ preventScroll: true });
}

async function draw({ at, you, pins }: Wanted) {
  const mine = (drawing = new AbortController());
  const { signal } = mine;
  page.classList.remove("map-failed");
  linkNames(false);
  again.hidden = true;
  text.textContent = "Loading the map";
  setDrawer(false);
  const slow = setTimeout(() => {
    text.textContent = "Still loading the map. The list works without it.";
  }, SLOW_MS);
  const limit = setTimeout(() => {
    mine.abort();
  }, LIBRARY_MS);
  const load = async () => {
    const { prepare, drawMap } = await import("./drawn-map.ts");
    await prepare();
    clearTimeout(limit);
    const on = {
      box: find("#map-box", HTMLElement),
      free: find("#map-free", HTMLElement),
      tools: find("#map-tools", HTMLElement),
      at,
      you,
      pins,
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
    drawn.look("jump");
  } catch {
    if (mine === drawing && wanted) fail();
  } finally {
    clearTimeout(slow);
    clearTimeout(limit);
  }
}

export function openMap(next: Wanted, choice: number | null) {
  wanted = next;
  before = scrollY;
  page.classList.add("with-map");
  offer.hidden = true;
  panel.hidden = false;
  // Nothing of the page is above the list now, so it goes in the list.
  if (!drawer.contains(closer)) list.before(closer);
  // The browser remembers how far the list was scrolled, also when it has other rows by now.
  if (next !== last) toListTop();
  last = next;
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
  void draw(next);
  if (choice !== null) chooseAgain(choice);
  settle();
  (chosen ? headingOf(card) : panel).focus({ preventScroll: true });
}

// Leaves the person at the place in the list where they are.
export function closeMap() {
  if (!wanted) return;
  const row = rowInView();
  wanted = null;
  drawing.abort();
  drawn = null;
  page.classList.remove("with-map", "map-failed");
  linkNames(true);
  panel.hidden = true;
  offer.hidden = false;
  if (list.previousElementSibling === closer) panel.before(closer);
  setChosen(null);
  measure();
  settle();
  if (row) row.scrollIntoView();
  else scrollTo(0, before);
  (row ? headingOf(row) : open).focus({ preventScroll: true });
}

export function prepareMap(on: {
  open: () => void;
  close: () => void;
  keep: (place: number | null) => void;
}) {
  keep = on.keep;
  prepareDrawer();
  open.addEventListener("click", on.open);
  close.addEventListener("click", on.close);
  me.addEventListener("click", () => {
    drawn?.look("slide");
  });
  find("#unchoose", HTMLButtonElement).addEventListener("click", unchoose);
  again.addEventListener("click", () => {
    if (!wanted) return;
    void draw(wanted);
    panel.focus({ preventScroll: true });
  });
}
