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
  rowOf(pin)?.scrollIntoView({ block: "nearest" });
  card.scrollIntoView({ block: "nearest" });
  find("h3", HTMLElement, card).focus({ preventScroll: true });
}

/** The rows then have their own buttons again, so nothing needs to be chosen. */
function fail() {
  drawing.abort();
  mark = null;
  const hadFocus = card.contains(document.activeElement);
  choose(null);
  if (hadFocus) panel.focus({ preventScroll: true });
  page.classList.add("map-failed");
  text.textContent = "The map did not load. The list still works.";
  again.hidden = false;
}

async function draw({ at, you, pins }: Wanted) {
  const mine = (drawing = new AbortController());
  const { signal } = mine;
  page.classList.remove("map-failed");
  again.hidden = true;
  text.textContent = "Loading the map";
  const slow = setTimeout(() => {
    text.textContent = "Still loading the map. The list works without it.";
  }, SLOW_MS);
  const limit = setTimeout(() => {
    mine.abort();
  }, GIVE_UP_MS);
  try {
    const drawn = await Promise.race([
      import("./drawn-map.ts").then(({ drawMap }) =>
        drawMap(
          {
            box: find("#map-box", HTMLElement),
            foot: find(".map-foot", HTMLElement),
            at,
            you,
            pins,
            choose,
          },
          signal,
        ),
      ),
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
  // On a phone, the nearest ER stays in view above the map, and the first rows below it.
  if (isBeside()) panel.scrollIntoView({ block: "nearest" });
  else find("#risk", HTMLElement).scrollIntoView();
  scrolled = { before, after: scrollY };
  settle();
  panel.focus({ preventScroll: true });
  void draw(next);
}

/** Leaves the person at the place in the list where they are. */
export function closeMap() {
  if (!wanted) return;
  const at = rowOf(chosen);
  const covered = isBeside() ? 0 : panel.getBoundingClientRect().bottom;
  const row = at ?? rows().find((one) => one.getBoundingClientRect().bottom > covered);
  const top = row?.getBoundingClientRect().top ?? 0;
  const { before, after } = scrolled;
  const isUntouched = !at && scrollY === after;

  wanted = null;
  drawing.abort();
  mark = null;
  choose(null);
  page.classList.remove("with-map", "map-failed");
  panel.hidden = true;
  offer.hidden = false;

  settle();
  if (isUntouched) scrollTo(0, before);
  else if (row) scrollBy(0, row.getBoundingClientRect().top - top);
  (at ? find("h3", HTMLElement, at) : open).focus({ preventScroll: true });
}

export function prepareMap(on: { open: () => void; close: () => void }) {
  open.addEventListener("click", on.open);
  find("#map-close", HTMLButtonElement).addEventListener("click", on.close);
  find("#unchoose", HTMLButtonElement).addEventListener("click", () => {
    const back = chosenWith;
    choose(null);
    back?.focus({ preventScroll: true });
  });
  again.addEventListener("click", () => {
    if (!wanted) return;
    void draw(wanted);
    panel.focus({ preventScroll: true });
  });
}
