import { isEnough, isSpotsAnswer, type Spot } from "../rules/spots.ts";
import { ask, faultOf } from "./ask.ts";
import { find } from "./page.ts";
import { openSheet, prepareSheet } from "./sheet.ts";
import { SLOW_MS } from "./waits.ts";

const PAUSE_MS = 250;
// Longer, so that someone who types slowly is not told off after one letter.
const TOO_LITTLE_MS = 1_000;
// Keeps the focus line around the text box in view.
const ROOM_PX = 8;
// Someone who zooms in sees a part of the page too, but moves over the sheet, which must then stay put.
const ZOOMED = 1.05;

const sheet = find("#where", HTMLDialogElement);
const note = find("#where-note", HTMLElement);
const field = find("#where .field", HTMLElement);
const form = find("#where-form", HTMLFormElement);
const input = find("#where-input", HTMLInputElement);
const status = find("#where-status", HTMLElement);
const list = find("#spots", HTMLElement);
const again = find("#where-again", HTMLButtonElement);
const lastWay = find("#where-last", HTMLButtonElement);
const somewhereElse = find("#where-else", HTMLElement);
const spotTemplate = find("#spot", HTMLTemplateElement);

// Goes up with every change to the text, so a late answer to an old one is dropped.
let latest = 0;
let asked = "";
let answered = false;
// True when the person pressed Enter and waits to be taken to the list.
let hurried = false;
let pause: ReturnType<typeof setTimeout> | undefined;

interface Use {
  choose: (spot: Spot) => void;
  leave: () => void;
  // Finds only our own places.
  hospitals?: { otherwise: string };
  // The last results, for when no place can be found without a signal.
  last?: { isThere: () => boolean; show: (fault: unknown, typed: string) => void };
}
let use: Use;
let fault: unknown;

// A count is only for screen readers, because the list shows it.
function say(text: string, { count = false, retry = false, elsewhere = false } = {}) {
  status.textContent = text;
  status.classList.toggle("unseen", count);
  again.hidden = !retry;
  lastWay.hidden = !retry || !use.last?.isThere();
  somewhereElse.hidden = !elsewhere;
  // On a very small screen the title scrolls away, so that the answer shows below the text box.
  if (text) sheet.scrollTop = field.offsetTop - ROOM_PX;
}

function askForMore() {
  say("Type at least 2 letters or numbers.");
}

function rowFor(spot: Spot) {
  const row = document.importNode(spotTemplate.content, true);
  find("[data-name]", HTMLElement, row).textContent = spot.name;
  find("[data-area]", HTMLElement, row).textContent = spot.area;
  find(spot.kind === "hospital" ? "[data-pin]" : "[data-hospital]", Element, row).remove();
  find("button", HTMLButtonElement, row).addEventListener("click", () => {
    use.choose(spot);
  });
  return row;
}

// Leaving the text box also hides the phone's keyboard, which covers the list.
function toList() {
  hurried = false;
  list.querySelector("button")?.focus();
}

async function look(text: string) {
  const mine = ++latest;
  const stale = () => mine !== latest;
  asked = text;
  answered = false;
  // Old rows must not be chosen for new text.
  list.replaceChildren();
  say("");
  const slow = setTimeout(() => {
    if (!stale()) say("Still looking. Your signal may be slow.", { elsewhere: true });
  }, SLOW_MS);
  try {
    const body = use.hospitals ? { text, only: "hospitals" } : { text };
    const { spots } = await ask("/api/places", body, isSpotsAnswer);
    if (stale()) return;
    answered = true;
    list.replaceChildren(...spots.map(rowFor));
    if (hurried) toList();
    if (spots.length)
      say(spots.length === 1 ? "1 place found" : `${spots.length} places found`, { count: true });
    else
      say(
        use.hospitals
          ? "No hospital found. Check the spelling, or type its town."
          : "No place found. Try a city or a landmark.",
        { elsewhere: true },
      );
  } catch (error) {
    if (stale()) return;
    fault = error;
    const { title, text: how } = faultOf(error, use.hospitals?.otherwise);
    say(`${title}. ${how}`, { retry: true, elsewhere: true });
  } finally {
    clearTimeout(slow);
  }
}

// An answer to the old text must not arrive under the new one.
function dropAnswer() {
  latest += 1;
  asked = "";
  answered = false;
  hurried = false;
}

function forget() {
  clearTimeout(pause);
  dropAnswer();
  list.replaceChildren();
  say("");
}

function onType() {
  clearTimeout(pause);
  const text = input.value.trim();
  const enough = isEnough(text);
  // Until there is enough to ask, the hint of what to type stays.
  sheet.classList.toggle("typing", enough);
  if (!enough) {
    forget();
    if (text) pause = setTimeout(askForMore, TOO_LITTLE_MS);
  } else if (text !== asked) {
    dropAnswer();
    pause = setTimeout(() => void look(text), PAUSE_MS);
  }
}

// `text` is what they typed before, to look for again.
export function openPlaces(why: string, text = "") {
  note.textContent = why;
  note.hidden = !why;
  input.value = text;
  sheet.classList.remove("typing");
  forget();
  openSheet(sheet);
  if (text) onType();
  // The reason says to type.
  if (why || text) input.focus();
}

export function closePlaces() {
  forget();
  sheet.close();
}

export function preparePlaces(on: Use) {
  use = on;
  prepareSheet(sheet, on.leave);
  input.addEventListener("input", onType);
  // Not on keydown: that would move the focus to the list first, and the same press would then choose from
  // it. Some phone keyboards also still hold the last word open when their search key is pressed.
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (answered) toList();
    else if (isEnough(input.value)) {
      hurried = true;
      // The last try failed. While new text waits to be asked, `asked` is empty.
      if (asked && !again.hidden) void look(asked);
    } else if (input.value.trim()) askForMore();
  });
  // A key that is held down repeats, also after the focus has moved to the list.
  list.addEventListener("keydown", (event) => {
    if (event.repeat && event.key === "Enter") event.preventDefault();
  });
  again.addEventListener("click", () => {
    input.focus();
    void look(input.value.trim());
  });

  lastWay.addEventListener("click", () => {
    use.last?.show(fault, asked);
  });

  // The keyboard of a phone covers the lower part of the page, and may push it up too. The sheet stands
  // at the bottom of what is left.
  const measure = () => {
    if (!visualViewport || visualViewport.scale > ZOOMED) return;
    const { height, offsetTop } = visualViewport;
    sheet.style.setProperty("--seen", `${Math.round(height)}px`);
    sheet.style.setProperty("--seen-top", `${Math.round(offsetTop)}px`);
  };
  visualViewport?.addEventListener("resize", () => {
    measure();
    if (document.activeElement === input) field.scrollIntoView({ block: "nearest" });
  });
  visualViewport?.addEventListener("scroll", measure);
  measure();
}
