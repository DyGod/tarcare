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
import { ask, faultOf, find, isNewVisit, settle, SLOW_MS } from "./page.ts";
import { readDraft, takeDraft, type Draft, type Hospital } from "./saved.ts";
import { closePlaces, openPlaces, preparePlaces } from "./where.ts";

declare global {
  interface Window {
    /** Only there when the page was built with a site key. */
    turnstile?: { reset: () => void };
  }
}

const SAVE_MS = 500;

const form = find("#report", HTMLFormElement);
const pick = find("#report-place", HTMLButtonElement);
const send = find("#report-send", HTMLButtonElement);
const status = find("#form-problem", HTMLElement);
const screens = { ask: find("#ask", HTMLElement), sent: find("#sent", HTMLElement) };

let hospital: Hospital | null = null;

function showHospital(chosen: Hospital | null) {
  hospital = chosen;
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

/** What is filled in stays in this tab's history, so Back and refresh do not lose it. */
function save() {
  history.replaceState({ hospital, fields: typed() } satisfies Draft, "");
}

function tell(name: keyof Problems, text = "") {
  find(`#${name}-problem`, HTMLElement).textContent = text;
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

function showSent(hmo: string) {
  find("[data-about]", HTMLElement, screens.sent).textContent = `${hmo} at ${hospital?.name ?? ""}`;
  history.replaceState(null, "");
  show("sent");
  find("#sent-title", HTMLElement).focus({ preventScroll: true });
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
  isSending = true;
  send.textContent = "Sending";
  status.textContent = "Sending your report.";
  const slow = setTimeout(() => {
    status.textContent = "Still sending. Your signal may be slow.";
  }, SLOW_MS);
  try {
    const answer = await ask("/api/report", body, isReportAnswer);
    if ("sent" in answer) {
      status.textContent = "";
      showSent(hmoOf(read.report.hmo)?.name ?? "");
    } else showProblems(answer.problems);
  } catch (error) {
    const { title, text } = faultOf(error, `write to ${SUPPORT}`);
    status.textContent = `${title}. ${text} What you filled in is still here.`;
  } finally {
    clearTimeout(slow);
    isSending = false;
    send.textContent = "Send report";
    // Its answer works only once.
    window.turnstile?.reset();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void submit();
});

let pause: ReturnType<typeof setTimeout> | undefined;
form.addEventListener("input", ({ target }) => {
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
    const changed = FIELDS.find((name) => name === target.name);
    if (changed) tell(changed);
  }
  // Safari refuses more than 100 changes to the history in 30 seconds.
  clearTimeout(pause);
  pause = setTimeout(save, SAVE_MS);
});

pick.addEventListener("click", () => {
  openPlaces("");
});
preparePlaces({
  hospitals: { otherwise: `write to ${SUPPORT}` },
  choose: ({ place, name, area }) => {
    if (place) showHospital({ place, name, area });
    tell("place");
    save();
    closePlaces();
  },
  leave: () => undefined,
});

// Someone at a desk may have heard about more than one HMO, in the same way.
find("#report-more", HTMLButtonElement).addEventListener("click", () => {
  const { day = "", how = "" } = typed();
  form.reset();
  fill({ hospital, fields: { day, how } });
  save();
  show("ask");
  find("#report-hmo", HTMLSelectElement).focus();
});

const today = manilaDay(new Date());
const day = find("#report-day", HTMLInputElement);
day.max = today;
day.min = yearBefore(today);
day.value = today;
const draft = isNewVisit() ? takeDraft() : readDraft(history.state);
if (draft) fill(draft);
save();
