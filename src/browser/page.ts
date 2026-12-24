// Opened over plain HTTP, the browser gives no location, and others on the same Wi-Fi could read what
// is typed. Localhost counts as secure.
if (!isSecureContext) location.replace(location.href.replace(/^http:/, "https:"));

export const SLOW_MS = 5_000;
export const GIVE_UP_MS = 15_000;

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
export function keepClear(one: HTMLElement, name: `--${string}`) {
  const measure = () => {
    const height = getComputedStyle(one).position === "sticky" ? one.offsetHeight : 0;
    document.documentElement.style.setProperty(name, `${height}px`);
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

// We were reached but could not answer, so the person's signal is not the problem.
export class ServerFault extends Error {}

class TooMany extends Error {}

export function faultOf(error: unknown, elsewhere = "search Google Maps") {
  if (error instanceof TooMany)
    return {
      title: "Too busy right now",
      text: `Too many requests came from your network. Wait a minute, then try again, or ${elsewhere}.`,
    };
  if (error instanceof ServerFault)
    return {
      title: "Something went wrong",
      text: `The problem is ours. Try again, or ${elsewhere}.`,
    };
  return { title: "No connection", text: "Check your signal, then try again." };
}

const PROBE_MS = 3_000;

// Returns what stops us from reaching the site, if anything. Only a request can tell.
export async function cutOff(): Promise<unknown> {
  try {
    await fetch("/", {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_MS),
    });
  } catch (error) {
    // A slow answer may still come, so it does not count.
    if (error instanceof TypeError) return error;
  }
  return null;
}

// Asks the API. What is sent goes in the body, because addresses end up in logs.
export async function ask<T>(
  address: string,
  body: object,
  isAnswer: (value: unknown) => value is T,
): Promise<T> {
  const response = await fetch(address, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(GIVE_UP_MS),
  });
  if (response.status === 429) throw new TooMany();
  const answer: unknown = await response.json().catch((error: unknown) => {
    // A dropped or timed out connection also lands here. Only unreadable text is our fault.
    throw error instanceof SyntaxError ? new ServerFault() : error;
  });
  // A refusal is also an answer when it says what to change.
  if (!isAnswer(answer)) throw new ServerFault();
  return answer;
}
