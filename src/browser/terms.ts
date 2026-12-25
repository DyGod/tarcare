import { find } from "./page.ts";
import { forget } from "./saved.ts";

const clear = find("#clear", HTMLButtonElement);
// It does nothing without this script, so it only shows from here on.
clear.hidden = false;
clear.addEventListener("click", () => {
  forget();
  find("#cleared", HTMLElement).textContent =
    "Cleared. Nothing is saved again until you make a new choice. A tab that is open on your results still remembers them until you close it.";
});
