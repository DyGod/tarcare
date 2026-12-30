// Also moves the page to HTTPS, as every page with a script does.
import "./here.ts";

const SETTLE_MS = 500;
let settled: ReturnType<typeof setTimeout> | undefined;

// Call it when a sheet or a screen appears. The second tap of a double tap would land on something
// the person has not seen yet, so for a moment nothing takes a tap. The keyboard still works.
export function settle() {
  clearTimeout(settled);
  document.documentElement.classList.add("settling");
  settled = setTimeout(() => {
    document.documentElement.classList.remove("settling");
  }, SETTLE_MS);
}

// Such a tap must not take the focus from the title either.
document.addEventListener("mousedown", (event) => {
  if (document.documentElement.classList.contains("settling")) event.preventDefault();
});

// Opening our address again in the same tab is a new visit, though the browser keeps the old state.
export const isNewVisit = () =>
  performance
    .getEntriesByType("navigation")
    .some((one) => one instanceof PerformanceNavigationTiming && one.type === "navigate");

// What stays at the top of the screen covers what is scrolled to, as by the keyboard. The styles keep
// that clear of it, and need its height for that, which changes with its words.
export function keepClear(one: HTMLElement) {
  const measure = () => {
    const height = getComputedStyle(one).position === "sticky" ? one.offsetHeight : 0;
    document.documentElement.style.setProperty("--stay", `${height}px`);
  };
  // The new height can change the size of other parts, which a browser takes for an endless loop.
  new ResizeObserver(() => requestAnimationFrame(measure)).observe(one);
  addEventListener("resize", measure);
  return measure;
}

export function find<T extends Element>(
  selector: string,
  kind: new () => T,
  within: ParentNode = document,
) {
  const found = within.querySelector(selector);
  if (!(found instanceof kind)) throw new Error(`The page has no ${selector}`);
  return found;
}

// Call it when every button works. Until then the page itself says that it has not started, because
// a script that never came cannot say so. See Unstarted.astro.
export function started() {
  find("#unstarted", HTMLElement).hidden = true;
}

// It opens the site without a signal next time. The page's own files go first.
addEventListener("load", () => {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js").catch(() => {
    // The browser may not allow it, as in a private window. The site then needs a signal.
  });
});
