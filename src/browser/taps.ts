import { TAPS } from "../rules/taps.ts";

// Adds 1 to our total of the day, for each link or button that is marked as one of these. The request
// has no cookies and no address of the page, which would say which hospital it was. The tap itself
// never waits for it, and nobody has to know when it fails.
document.addEventListener("click", ({ target }) => {
  const tap = TAPS.find((one) => target instanceof Element && target.closest(`[data-${one}]`));
  if (!tap) return;
  fetch("/api/tap", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(tap),
    credentials: "omit",
    referrerPolicy: "no-referrer",
    // It goes on when the tap leaves the page.
    keepalive: true,
  }).catch(() => undefined);
});
