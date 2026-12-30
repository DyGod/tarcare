import type { Pin } from "../rules/pins.ts";
import { cardFor, fillAllWays, type Shown } from "./card.ts";
import { find } from "./page.ts";

// The list of results, and what goes with it: the infirmary that is closer, and the way to the map. All
// that changes in these parts of the page changes here. The drawer only measures and scrolls them.
const list = find("#places", HTMLElement);
const top = find("#results-top", HTMLElement);
const saved = find("#saved", HTMLElement);
const toMap = find("#to-map", HTMLElement);
export const closer = find("#closer", HTMLElement);

let shown: Shown | null = null;
let chosen: HTMLElement | undefined;
let isBesideMap = false;

export const rows = () => [...list.querySelectorAll("li")];
export const chosenRow = () => chosen;
export const rowOf = (pin: Pin | null) => (pin?.number ? rows()[pin.number - 1] : undefined);
export const numberIn = (row: Element) => find(".num", HTMLButtonElement, row);
export const isInList = (one: Element) => list.contains(one);

function placeCloser() {
  // With only the nearest ER to show, that comes first.
  if (!shown?.hmo) toMap.after(closer);
  // Nothing of the page is above the list then, so it goes in the list.
  else if (isBesideMap) list.before(closer);
  else saved.after(closer);
}

// Also over a screen without a list, which says that nothing matched. Null for any other screen.
export function showCloser(next: Shown | null) {
  const infirmary = next?.answer.infirmary;
  closer.hidden = !infirmary;
  if (!next) return;
  shown = next;
  placeCloser();
  if (!infirmary) return;
  fillAllWays(closer, infirmary);
  find("[data-near]", HTMLElement, closer).textContent = next.said.infirmary;
}

export function fillList(next: Shown, hasMap: boolean) {
  shown = next;
  chosen = undefined;
  list.replaceChildren(...next.said.places.map((place) => cardFor(place, next)));
  top.classList.toggle("unseen", !next.hmo && !next.isSaved);
  toMap.hidden = !hasMap;
  if (next.hmo) top.append(toMap);
  else list.after(toMap);
}

// Beside the map, all of a row chooses its hospital, and the name on the card is the link to its page.
export function linkNames(isLinked: boolean) {
  for (const link of list.querySelectorAll<HTMLAnchorElement>("[data-page]")) {
    if (isLinked) link.href = link.dataset.page ?? "";
    else link.removeAttribute("href");
  }
}

// `pins` has those of the list first, in its order.
export function goBesideMap(pins: Pin[], choose: (pin: Pin, from: HTMLElement) => void) {
  isBesideMap = true;
  toMap.hidden = true;
  placeCloser();
  for (const [i, row] of rows().entries()) {
    const pin = pins[i];
    if (!pin) continue;
    const button = numberIn(row);
    button.textContent = String(pin.number);
    button.ariaLabel = `${pin.number}. Show ${pin.place.name} on the map`;
    button.onclick = () => {
      choose(pin, button);
    };
  }
}

export function leaveMap() {
  isBesideMap = false;
  toMap.hidden = false;
  placeCloser();
  linkNames(true);
}

export function markRow(pin: Pin | null) {
  chosen = rowOf(pin);
  for (const row of rows()) numberIn(row).ariaCurrent = String(row === chosen);
}

// The same as its row, for on the map. There the number is a button, and here it only says which pin
// this is.
export function cardOf(pin: Pin): Node[] {
  if (!shown) return [];
  const card = cardFor(pin.place, shown);
  const number = document.createElement("span");
  number.className = pin.number ? "num" : "num er";
  number.textContent = pin.number ? String(pin.number) : pin.isEr ? "ER" : "";
  find(".num", HTMLElement, card).replaceWith(number);
  return [card];
}
