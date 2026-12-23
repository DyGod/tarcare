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
    leave();
  };
  find(".close", HTMLButtonElement, sheet).addEventListener("click", close);
  sheet.addEventListener("cancel", close);
  sheet.addEventListener("click", ({ target, clientX: x, clientY: y }) => {
    // A tap in a gap between two buttons also lands on the sheet itself.
    const { left, right, top, bottom } = sheet.getBoundingClientRect();
    if (target === sheet && (x < left || x > right || y < top || y > bottom)) close();
  });
}
