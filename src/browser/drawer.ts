import { find } from "./page.ts";

// The list as a drawer over the open map. Where all of the list has room, the styles hide the bar and
// give it its height, and then it only scrolls.
const page = find("main", HTMLElement);
const stay = find("#stay", HTMLElement);
const panel = find("#map", HTMLElement);
const foot = find("#map-foot", HTMLElement);
const perch = find("#perch", HTMLElement);
const drawer = find("#results", HTMLElement);
const bar = find("#pull", HTMLButtonElement);
const inside = find("#inside", HTMLElement);
const title = find("#results-top", HTMLElement);

// Enough of the map for its buttons, the person and a pin.
const MAP_PX = 128;
// A finger never holds quite still during a tap.
const SLOP_PX = 6;
const FLICK_PX_PER_MS = 0.4;

let isUp = false;

const isDrawer = () => bar.offsetHeight > 0;
const boxOf = (one: Element) => one.getBoundingClientRect();
// What the title takes of the list, when it stays while the rest goes by.
const kept = () => (getComputedStyle(title).position === "sticky" ? title.offsetHeight : 0);
// The list scrolls by itself, but without a map, large text goes by under the nearest ER as one page.
const topInView = () => Math.max(boxOf(inside).top + kept(), boxOf(stay).bottom);
const isInView = (one: Element) => boxOf(one).bottom > topInView() + 1;
const chosenRow = () => inside.querySelector<HTMLElement>('li:has(.num[aria-current="true"])');

// Everything in the list from top to bottom, of which the short drawer shows a few.
const parts = () =>
  [...inside.querySelectorAll<HTMLElement>(":scope > :not(ol), li")].filter(
    (part) => part.offsetHeight > 0 && !(part === title && kept()),
  );
// The one that stays at the top while the drawer slides, because the list cannot scroll far enough yet.
let first: Element | undefined;

export function bringToTop(one: Element) {
  for (const scroller of [inside, page]) scroller.scrollTop += boxOf(one).top - topInView();
}

export function toListTop() {
  for (const scroller of [inside, page]) scroller.scrollTop = 0;
}

// Where the person is in the list. Nothing when they are still at its start.
export const rowInView = () =>
  chosenRow() ??
  (inside.scrollTop + page.scrollTop > 0
    ? [...inside.querySelectorAll("li")].find(isInView)
    : undefined);

// Three rows and a part of the next, which shows that there is more. Fewer when the map would be too
// small: at last one row alone, or only the bar.
function shortHeight() {
  const room =
    boxOf(drawer).bottom - boxOf(stay).bottom - foot.offsetHeight - perch.offsetHeight - MAP_PX;
  const all = parts();
  const heights = all.slice(all.findIndex((part) => part === first)).map((one) => one.offsetHeight);
  for (const count of [3.25, 2.25, 1.25, 1]) {
    const shown = heights.reduce(
      (sum, height, i) => sum + height * Math.min(1, Math.max(0, count - i)),
      0,
    );
    const height = bar.offsetHeight + kept() + shown;
    if (height <= room) return height;
  }
  return bar.offsetHeight;
}

// The only place that says how the drawer stands. Call it too when what is on the map changes.
export function setDrawer(up: boolean) {
  isUp = up && isDrawer();
  page.classList.toggle("up", isUp);
  if (isUp && panel.contains(document.activeElement)) bar.focus();
  // All of it is behind the drawer then, except for an edge that closes the drawer.
  for (const part of panel.children) part.toggleAttribute("inert", isUp);
  bar.ariaExpanded = String(isUp);
  const count = inside.querySelectorAll("li").length;
  // With only one, the rest is what is said about it.
  const more = count > 1 ? `Show all ${count}` : "Show more";
  find("span", HTMLElement, bar).textContent = isUp ? "Show less" : more;
  first = isUp ? undefined : (chosenRow() ?? parts().find(isInView));
  if (isUp) return;
  // The keyboard then scrolls to a row beside the title or the nearest ER, not under it.
  inside.style.scrollPaddingTop = `${kept()}px`;
  page.style.scrollPaddingTop = `${boxOf(stay).bottom}px`;
  if (!isDrawer()) {
    chosenRow()?.scrollIntoView({ block: "nearest" });
    return;
  }
  const setHeight = (height: number) => {
    page.style.setProperty("--short", `${height}px`);
  };
  // The card then has the height it needs, which tells what is left.
  setHeight(bar.offsetHeight);
  setHeight(shortHeight());
  if (first) bringToTop(first);
}

export function prepareDrawer() {
  let from: { y: number; height: number } | null = null;
  let last = { y: 0, time: 0 };
  let speed = 0;
  let isDragged = false;
  bar.addEventListener("pointerdown", ({ isPrimary, button, clientY, timeStamp, pointerId }) => {
    if (!isPrimary || button) return;
    from = { y: clientY, height: drawer.offsetHeight };
    last = { y: clientY, time: timeStamp };
    isDragged = false;
    bar.setPointerCapture(pointerId);
  });
  bar.addEventListener("pointermove", ({ isPrimary, clientY, timeStamp }) => {
    if (!from || !isPrimary) return;
    const moved = from.y - clientY;
    if (!isDragged && Math.abs(moved) < SLOP_PX) return;
    isDragged = true;
    speed = (last.y - clientY) / Math.max(1, timeStamp - last.time);
    last = { y: clientY, time: timeStamp };
    drawer.classList.add("held");
    drawer.style.height = `${Math.max(bar.offsetHeight, from.height + moved)}px`;
  });
  const letGo = (up: boolean) => {
    from = null;
    if (!isDragged) return;
    drawer.classList.remove("held");
    drawer.style.height = "";
    setDrawer(up);
    // A drag with a mouse ends in a click, right after this.
    setTimeout(() => (isDragged = false));
  };
  bar.addEventListener("pointerup", ({ isPrimary, clientY, timeStamp }) => {
    if (!from || !isPrimary) return;
    const isFlick = Math.abs(speed) > FLICK_PX_PER_MS && timeStamp - last.time < 50;
    letGo((isFlick ? speed : from.y - clientY) > 0);
  });
  bar.addEventListener("pointercancel", () => {
    letGo(isUp);
  });
  bar.addEventListener("click", () => {
    if (!isDragged) setDrawer(!isUp);
  });
  // Nothing in the map takes a tap while the drawer is up. A tap on the edge beside the list must land
  // on the map itself, or a phone gives it to the row next to it.
  panel.addEventListener("click", () => {
    if (isUp) setDrawer(false);
  });
  // The keyboard gets to see all of a row, also when only the bar has room.
  inside.addEventListener("focusin", ({ target }) => {
    if (panel.hidden || !(target instanceof HTMLElement)) return;
    if (!target.matches(":focus-visible")) return;
    const row = target.closest("li") ?? target;
    if (isDrawer() && !inside.offsetHeight) {
      setDrawer(true);
      first = row;
      bringToTop(row);
    } else if (target.matches(".num")) row.scrollIntoView({ block: "nearest" });
  });
  new ResizeObserver(() => {
    if (first && isDrawer() && !isDragged) bringToTop(first);
  }).observe(inside);
  addEventListener("resize", () => {
    if (!panel.hidden) setDrawer(isUp);
  });
}
