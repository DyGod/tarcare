import { isEnough, isSpotsAnswer, type Spot } from "../rules/spots.ts";
import { ask, find, ServerFault, SLOW_MS } from "./page.ts";

const PAUSE_MS = 250;

const sheet = find("#where", HTMLDialogElement);
const note = find("#where-note", HTMLElement);
const input = find("#where-input", HTMLInputElement);
const status = find("#where-status", HTMLElement);
const list = find("#spots", HTMLElement);
const again = find("#where-again", HTMLButtonElement);
const maps = find("#where-maps", HTMLElement);
const spotTemplate = find("#spot", HTMLTemplateElement);

/** Goes up with every change to the text, so a late answer to an old one is dropped. */
let latest = 0;
let asked = "";
/** True when the person pressed Enter and waits to be taken to the list. */
let hurried = false;
let pause: ReturnType<typeof setTimeout> | undefined;
let choose: (spot: Spot) => void;

/** Says what happened. A count is only for screen readers, because the list shows it. */
function say(text: string, { count = false, retry = false, elsewhere = false } = {}) {
  status.textContent = text;
  status.classList.toggle("unseen", count);
  again.hidden = !retry;
  maps.hidden = !elsewhere;
}

function rowFor(spot: Spot) {
  const row = document.importNode(spotTemplate.content, true);
  find("[data-name]", HTMLElement, row).textContent = spot.name;
  find("[data-area]", HTMLElement, row).textContent = spot.area;
  find(spot.kind === "hospital" ? "[data-pin]" : "[data-hospital]", Element, row).remove();
  find("button", HTMLButtonElement, row).addEventListener("click", () => {
    choose(spot);
  });
  return row;
}

/** Leaving the text box also hides the phone's keyboard, which covers the list. */
function toList() {
  hurried = false;
  list.querySelector("button")?.focus();
}

async function look(text: string) {
  const mine = ++latest;
  const stale = () => mine !== latest;
  asked = text;
  say("");
  const slow = setTimeout(() => {
    if (!stale()) say("Still looking. Your signal may be slow.", { elsewhere: true });
  }, SLOW_MS);
  try {
    const { spots } = await ask("/api/places", { text }, isSpotsAnswer);
    if (stale()) return;
    list.replaceChildren(...spots.map(rowFor));
    list.scrollTop = 0;
    if (hurried) toList();
    if (spots.length)
      say(spots.length === 1 ? "1 place found" : `${spots.length} places found`, { count: true });
    else say("No place found. Try a city or a landmark.", { elsewhere: true });
  } catch (error) {
    if (stale()) return;
    list.replaceChildren();
    say(
      error instanceof ServerFault
        ? "Something went wrong. The problem is ours. Try again, or search Google Maps."
        : "No connection. Check your signal, then try again.",
      { retry: true, elsewhere: true },
    );
  } finally {
    clearTimeout(slow);
  }
}

function forget() {
  clearTimeout(pause);
  latest += 1;
  asked = "";
  hurried = false;
  list.replaceChildren();
  say("");
}

function onType() {
  clearTimeout(pause);
  const text = input.value.trim();
  sheet.classList.toggle("typing", text !== "");
  if (!isEnough(text)) forget();
  else if (text !== asked) {
    // An answer to the old text must not arrive under the new one.
    latest += 1;
    asked = "";
    hurried = false;
    pause = setTimeout(() => void look(text), PAUSE_MS);
  }
}

export function openSheet(why = "") {
  note.textContent = why;
  note.hidden = !why;
  input.value = "";
  sheet.classList.remove("typing");
  forget();
  if (!sheet.open) sheet.showModal();
  input.focus();
}

export function closeSheet() {
  forget();
  sheet.close();
}

/** `leave` runs when the person closes the sheet without choosing. */
export function prepareSheet(on: { choose: (spot: Spot) => void; leave: () => void }) {
  choose = on.choose;
  const leave = () => {
    closeSheet();
    on.leave();
  };
  input.addEventListener("input", onType);
  input.addEventListener("keydown", ({ key, isComposing }) => {
    if (key !== "Enter" || isComposing) return;
    // While an answer is still to come, the list belongs to older text.
    if (asked && status.textContent) toList();
    else hurried = isEnough(input.value);
  });
  again.addEventListener("click", () => {
    input.focus();
    void look(input.value.trim());
  });
  find("#where-close", HTMLButtonElement).addEventListener("click", leave);
  sheet.addEventListener("click", ({ target }) => {
    if (target === sheet) leave();
  });
  sheet.addEventListener("cancel", leave);

  // The phone's keyboard covers part of the screen, and the sheet stays above it.
  const measure = () => {
    const seen = visualViewport?.height ?? innerHeight;
    sheet.style.setProperty("--seen", `${Math.round(seen)}px`);
  };
  visualViewport?.addEventListener("resize", measure);
  measure();
}
