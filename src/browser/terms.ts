import { find } from "./page.ts";
import { forget } from "./saved.ts";

const clear = find("#clear", HTMLButtonElement);
// It does nothing without this script, so it only shows from here on.
clear.hidden = false;
clear.addEventListener("click", () => {
  forget();
  find("#cleared", HTMLElement).textContent =
    "Cleared. Nothing is saved again until you make a new choice. The history of your browser still has the HMO and the place of your results. You can clear that in your browser.";
});
