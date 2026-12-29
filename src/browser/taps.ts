import { isTapPage, TAPS } from "../rules/taps.ts";
import { count } from "./count.ts";

// Only the kind of the tap and the kind of the page go in a total, as the page itself says.
document.addEventListener("click", ({ target }) => {
  const kind = TAPS.find((one) => target instanceof Element && target.closest(`[data-${one}]`));
  const { tapPage: page } = document.body.dataset;
  if (kind && isTapPage(page)) count("/api/tap", { kind, page });
});
