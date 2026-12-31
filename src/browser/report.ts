import { readAddress } from "../rules/address.ts";
import { hmoOf } from "../rules/hmos.ts";
import {
  FIELDS,
  isReportAnswer,
  manilaDay,
  readReport,
  SUPPORT,
  yearBefore,
  type Problems,
} from "../rules/report.ts";
import { ask, faultOf } from "./ask.ts";
import { count } from "./count.ts";
import { linkedHospital } from "./linked.ts";
import { find, isNewVisit, settle, started } from "./page.ts";
import { reportStepsIn } from "./report-steps.ts";
import { isHospital, takeDraft, type Draft, type Hospital } from "./saved.ts";
import { SLOW_MS } from "./waits.ts";
import { closePlaces, openPlaces, preparePlaces } from "./where.ts";

declare global {
  interface Window {
    // Only there when the page was built with a site key.
    turnstile?: { reset: () => void };
  }
}

const form = find("#report", HTMLFormElement);
const pick = find("#report-place", HTMLButtonElement);
const placeAgain = find("#place-again", HTMLButtonElement);
const send = find("#report-send", HTMLButtonElement);
const status = find("#form-problem", HTMLElement);
const screens = { ask: find("#ask", HTMLElement), sent: find("#sent", HTMLElement) };

let hospital: Hospital | null = null;
// The hospital whose page they came from, until we have read its name or they choose one.
let linked = readAddress(location.hash).at;

function showHospital(chosen: Hospital | null) {
  hospital = chosen;
  if (chosen) linked = null;
  placeAgain.hidden = true;
  pick.classList.toggle("filled", chosen !== null);
  find("b", HTMLElement, pick).textContent = chosen?.name ?? "Choose";
  find("[data-area]", HTMLElement, pick).textContent = chosen?.area ?? "";
}

function fill(draft: Draft) {
  showHospital(draft.hospital);
  for (const name of FIELDS) {
    const value = draft.fields[name];
    const field = form.elements.namedItem(name);
    if (value === undefined) continue;
    if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)
      field.value = value;
    else if (field instanceof RadioNodeList) field.value = value;
  }
}

const typed = () =>
  Object.fromEntries(
    [...new FormData(form)].flatMap(([name, value]) =>
      typeof value === "string" ? [[name, value]] : [],
    ),
  );

const steps = reportStepsIn({
  history,
  location,
  filled: () => ({ hospital, fields: typed(), linked }),
  fill,
  showSheet(isOpen) {
    if (isOpen) openPlaces("");
    else closePlaces();
  },
});

function write(element: HTMLElement, text: string) {
  const [before = "", after] = text.split(SUPPORT);
  element.textContent = before;
  if (after === undefined) return;
  const link = document.createElement("a");
  link.href = `mailto:${SUPPORT}`;
  link.textContent = SUPPORT;
  element.append(link, after);
}

function tell(name: keyof Problems, text = "") {
  write(find(`#${name}-problem`, HTMLElement), text);
  const field = form.elements.namedItem(name);
  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)
    field.ariaInvalid = text ? "true" : null;
}

function showProblems(problems: Problems) {
  for (const name of [...FIELDS, "form"] as const) tell(name, problems[name]);
  const first = FIELDS.find((name) => problems[name]);
  if (!first) return;
  const field = first === "place" ? pick : form.elements.namedItem(first);
  const target = field instanceof RadioNodeList ? field[0] : field;
  if (target instanceof HTMLElement) target.focus();
}

function show(name: keyof typeof screens) {
  for (const [key, screen] of Object.entries(screens)) screen.hidden = key !== name;
  scrollTo(0, 0);
  settle();
}

function showSent(about: string) {
  find("[data-about]", HTMLElement, screens.sent).textContent = about;
  steps.sent();
  show("sent");
  find("#sent-title", HTMLElement).focus({ preventScroll: true });
}

// The rest of the form works meanwhile.
async function takeLinked() {
  if (linked === null) return;
  placeAgain.hidden = true;
  tell("place");
  find("b", HTMLElement, pick).textContent = "Finding the hospital";
  let problem = "We do not have that hospital. Choose one here.";
  try {
    const found = await linkedHospital(linked);
    // By now the person may have chosen one themselves.
    if (hospital) return;
    linked = null;
    if (isHospital(found)) {
      const { place, name, area } = found;
      showHospital({ place, name, area });
      problem = "";
    } else showHospital(null);
    steps.save();
  } catch (error) {
    if (hospital) return;
    showHospital(null);
    const { title, text } = faultOf(error, "choose it here");
    problem = `${title}. ${text}`;
    placeAgain.hidden = false;
  }
  tell("place", problem);
}

let isSending = false;

async function submit() {
  if (isSending) return;
  const body = { ...typed(), place: hospital?.place, took: Math.round(performance.now()) };
  const read = readReport(body, manilaDay(new Date()));
  if ("problems" in read) {
    showProblems(read.problems);
    return;
  }
  showProblems({});
  // They can choose another hospital before the answer comes.
  const about = `${hmoOf(read.report.hmo)?.name ?? ""} at ${hospital?.name ?? ""}`;
  isSending = true;
  send.textContent = "Sending";
  status.textContent = "Sending your update.";
  const slow = setTimeout(() => {
    status.textContent = "Still sending. Your signal may be slow.";
  }, SLOW_MS);
  try {
    const answer = await ask("/api/report", body, isReportAnswer);
    if ("sent" in answer) {
      status.textContent = "";
      showSent(about);
    } else showProblems(answer.problems);
  } catch (error) {
    const { title, text } = faultOf(error, `write to ${SUPPORT}`);
    write(status, `${title}. ${text} What you filled in is still here.`);
  } finally {
    clearTimeout(slow);
    isSending = false;
    send.textContent = "Send update";
    // Its answer works only once.
    window.turnstile?.reset();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void submit();
});

form.addEventListener("input", ({ target }) => {
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
    const changed = FIELDS.find((name) => name === target.name);
    if (changed) tell(changed);
  }
  steps.saveSoon();
});

addEventListener("pagehide", steps.save);
addEventListener("popstate", steps.popped);
pick.addEventListener("click", steps.openSheet);
preparePlaces({
  hospitals: { otherwise: `write to ${SUPPORT}` },
  choose: ({ place, name, area }) => {
    if (place) showHospital({ place, name, area });
    tell("place");
    steps.leaveSheet();
  },
  leave: steps.leaveSheet,
});

// Someone at a desk may have heard about more than one HMO, in the same way.
find("#report-more", HTMLButtonElement).addEventListener("click", () => {
  const { day = "", how = "" } = typed();
  form.reset();
  steps.another({ hospital, fields: { day, how } });
  show("ask");
  find("#report-hmo", HTMLSelectElement).focus();
});

const day = find("#report-day", HTMLInputElement);
// Again each time they come to the day, because a form can stay open past midnight.
const limitDay = () => {
  day.max = manilaDay(new Date());
  day.min = yearBefore(day.max);
};
limitDay();
day.addEventListener("focus", limitDay);
// On a slow signal, people answer before this script is here. Their answers stay.
const answered = Object.entries(typed()).filter(([, value]) => value);
day.value ||= day.max;
// A draft that nobody came for is dropped here.
const passed = takeDraft();
if (passed) Object.assign(passed.fields, Object.fromEntries(answered));
steps.open(isNewVisit(), passed);
void takeLinked();
placeAgain.addEventListener("click", () => {
  void takeLinked();
  // This button is gone now.
  pick.focus();
});
started();
// Once for each visit, and not for a refresh or Back, so that we know how many go on to send it.
if (isNewVisit()) count("/api/opened", "opened");
