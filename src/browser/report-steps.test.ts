import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { madeUpTab } from "./made-up-tab.ts";
import { reportStepsIn } from "./report-steps.ts";
import type { Draft } from "./saved.ts";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const MAKATI = { place: 7, name: "Makati Medical Center", area: "Makati City" };
const PASIG = { place: 9, name: "The Medical City", area: "Pasig City" };
const EMPTY: Draft = { hospital: null, fields: {} };

// The form in a tab. What is in the tab survives a refresh, and what is on the screen does not.
function formIn(address = "/report/", passed: Draft | null = null) {
  const tab = madeUpTab(address, () => {
    steps.popped();
  });
  const form = { ...structuredClone(EMPTY), linked: null as number | null, isSheetOpen: false };
  const make = () =>
    reportStepsIn({
      history: tab.history,
      location: tab.location,
      filled: () => ({ hospital: form.hospital, fields: { ...form.fields }, linked: form.linked }),
      fill: (draft) => Object.assign(form, structuredClone(draft)),
      showSheet: (isOpen) => (form.isSheetOpen = isOpen),
    });
  let steps = make();
  const begin = (isNewVisit: boolean) => {
    Object.assign(form, structuredClone(EMPTY), { isSheetOpen: false });
    steps = make();
    steps.open(isNewVisit, passed);
  };
  begin(true);
  return {
    tab,
    form,
    begin,
    get steps() {
      return steps;
    },
    refresh: () => {
      begin(false);
    },
    // What the browser does right after a tap, such as going back.
    settled: () => vi.advanceTimersByTime(0),
  };
}

test("a refresh keeps what is filled in, and a new visit begins with an empty form", () => {
  const { form, steps, refresh, begin } = formIn();
  Object.assign(form, { hospital: PASIG, fields: { hmo: "philcare" } });
  steps.save();
  refresh();
  expect(form).toMatchObject({ hospital: PASIG, fields: { hmo: "philcare" } });
  begin(true);
  expect(form).toMatchObject(EMPTY);
});

test("typing is saved once, after a pause", () => {
  const { form, steps, tab } = formIn();
  const replace = vi.spyOn(tab.history, "replaceState");
  for (const link of ["w", "ww", "www"]) {
    form.fields = { link };
    steps.saveSoon();
    vi.advanceTimersByTime(300);
  }
  expect(replace).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(replace).toHaveBeenCalledOnce();
  expect(tab.history.state).toMatchObject({ fields: { link: "www" } });
});

test("what a card passes along counts only for the visit from that card", () => {
  const passed: Draft = { hospital: MAKATI, fields: { hmo: "maxicare" } };
  const { form, tab } = formIn("/report/#from-card", passed);
  expect(form).toMatchObject(passed);
  // A copy of the address opens an empty form.
  expect(tab.address).toBe("/report/");
  expect(formIn("/report/", passed).form).toMatchObject(EMPTY);
});

test("the address names the hospital of a link until its name is known", () => {
  const { form, steps, tab } = formIn("/report/#at=652");
  form.linked = 652;
  steps.save();
  expect(tab.address).toBe("/report/#at=652");
  Object.assign(form, { linked: null, hospital: MAKATI });
  steps.save();
  expect(tab.address).toBe("/report/");
});

test("Back closes the sheet, Forward and a refresh open it, and the form stays", () => {
  const { form, steps, tab, refresh } = formIn();
  form.fields = { how: "called" };
  steps.openSheet();
  expect(form.isSheetOpen).toBe(true);
  refresh();
  expect(form).toMatchObject({ isSheetOpen: true, fields: { how: "called" } });
  tab.go(-1);
  expect(form).toMatchObject({ isSheetOpen: false, fields: { how: "called" } });
  tab.go(1);
  expect(form.isSheetOpen).toBe(true);
});

test("a new visit from the open sheet begins with the form", () => {
  const { form, steps, begin, refresh } = formIn();
  steps.openSheet();
  begin(true);
  expect(form.isSheetOpen).toBe(false);
  refresh();
  expect(form.isSheetOpen).toBe(false);
});

test("a hospital chosen in the sheet is kept, and the sheet leaves no step behind", () => {
  const { form, steps, tab, settled, refresh } = formIn();
  steps.openSheet();
  form.hospital = MAKATI;
  steps.leaveSheet();
  expect(form.isSheetOpen).toBe(false);
  settled();
  refresh();
  expect(form).toMatchObject({ hospital: MAKATI, isSheetOpen: false });
  expect(() => {
    tab.go(-1);
  }).toThrow("Left the site");
});

test("no step brings back a report that is sent", () => {
  const { form, steps, tab, settled, refresh } = formIn();
  Object.assign(form, { hospital: PASIG, fields: { hmo: "philcare" } });
  // They opened the sheet while it was being sent, and a save still waits.
  steps.saveSoon();
  steps.openSheet();
  steps.sent();
  expect(form.isSheetOpen).toBe(false);
  settled();
  vi.runAllTimers();
  steps.save();
  expect(tab.history.state).toBeNull();
  tab.go(1);
  expect([tab.history.state, form.isSheetOpen]).toEqual([null, false]);
  refresh();
  expect(form).toMatchObject(EMPTY);
});

test("a report that is sent with the sheet closed stays where it is", () => {
  const { steps, tab, settled } = formIn();
  steps.openSheet();
  // The browser has not gone back yet when the answer comes.
  steps.leaveSheet();
  steps.sent();
  settled();
  expect(tab.history.state).toBeNull();
});

test("after a report is sent, only another one is kept", () => {
  const { form, steps, tab, refresh } = formIn();
  Object.assign(form, { hospital: PASIG, fields: { hmo: "philcare", how: "called" } });
  steps.save();
  steps.sent();
  expect(tab.history.state).toBeNull();
  steps.another({ hospital: PASIG, fields: { how: "called" } });
  expect(tab.history.state).toMatchObject({ hospital: PASIG, fields: { how: "called" } });
  form.fields = { how: "called", hmo: "avega" };
  steps.save();
  refresh();
  expect(form).toMatchObject({ hospital: PASIG, fields: { how: "called", hmo: "avega" } });
});
