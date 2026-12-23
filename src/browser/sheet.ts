import { find, settle } from "./page.ts";

export function openSheet(sheet: HTMLDialogElement) {
  if (!sheet.open) sheet.showModal();
  settle();
  // A screen reader starts at the title, and no phone keyboard covers the choices.
  find("h2", HTMLElement, sheet).focus();
}

/** `leave` runs when the person closes the sheet without choosing. */
export function prepareSheet(sheet: HTMLDialogElement, leave: () => void) {
  const close = () => {
    sheet.close();
    // A double tap would otherwise use a button that was under the sheet.
    settle();
    leave();
  };
  find(".close", HTMLButtonElement, sheet).addEventListener("click", close);
  sheet.addEventListener("cancel", close);
  const isBeside = ({ target, clientX: x, clientY: y }: MouseEvent) => {
    // A tap in a gap between two buttons also lands on the sheet itself.
    const { left, right, top, bottom } = sheet.getBoundingClientRect();
    return target === sheet && (x < left || x > right || y < top || y > bottom);
  };
  /** Selecting what was typed with a mouse can end beside the sheet, so the press must start there. */
  let pressedBeside = false;
  sheet.addEventListener("pointerdown", (event) => {
    pressedBeside = isBeside(event);
  });
  sheet.addEventListener("click", (event) => {
    if (pressedBeside && isBeside(event)) close();
  });
}
