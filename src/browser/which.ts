import { hmoOf } from "../rules/hmos.ts";
import { find } from "./page.ts";
import { openSheet, prepareSheet } from "./sheet.ts";

const sheet = find("#which", HTMLDialogElement);
const note = find("#which-note", HTMLElement);
const others = find("#which-other", HTMLSelectElement);
const use = find("#which-use", HTMLButtonElement);

// On some computers the arrow keys choose at once, so passing by an HMO must not pick it.
let byKeys = false;

export function openHmos() {
  others.value = "";
  use.hidden = true;
  openSheet(sheet);
}

export function noteHmos(text: string) {
  note.textContent = text;
  note.hidden = !text;
}

export const closeHmos = () => {
  sheet.close();
};

export function prepareHmos(on: { choose: (hmo: string) => void; leave: () => void }) {
  prepareSheet(sheet, on.leave);
  for (const button of sheet.querySelectorAll<HTMLButtonElement>(".names button"))
    button.addEventListener("click", () => {
      on.choose(button.value);
    });
  others.addEventListener("keydown", () => (byKeys = true));
  others.addEventListener("pointerdown", () => (byKeys = false));
  others.addEventListener("change", () => {
    const hmo = hmoOf(others.value);
    use.hidden = !hmo;
    if (!hmo) return;
    if (byKeys) use.textContent = `Use ${hmo.name}`;
    else on.choose(hmo.id);
  });
  use.addEventListener("click", () => {
    on.choose(others.value);
  });
}
