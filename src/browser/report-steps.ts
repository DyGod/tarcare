import { FROM_CARD, hashOf } from "../rules/address.ts";
import { isObject } from "../rules/nearby.ts";
import { readDraft, type Draft } from "./saved.ts";

const SAVE_MS = 500;

interface Page {
  // Those of the browser. The tests have their own.
  history: Pick<History, "state" | "pushState" | "replaceState" | "back">;
  location: Pick<Location, "pathname" | "hash">;
  // What is filled in now. `linked` is the hospital that the address names, until its name is known or
  // they choose one.
  filled: () => Draft & { linked: number | null };
  fill: (draft: Draft) => void;
  showSheet: (isOpen: boolean) => void;
}

// Where the person is in the form, and what they filled in. It is kept in this tab's history, so Back
// and refresh lose nothing. The sheet with the hospitals is a step over the form, so that Back closes
// it. A caller never writes to the history.
export function reportStepsIn({ history, location, filled, fill, showSheet }: Page) {
  let isSheetOpen = false;
  let isSent = false;
  let pause: ReturnType<typeof setTimeout> | undefined;

  const isSheet = () => isObject(history.state) && history.state.sheet === true;

  function save(sheet = isSheet()) {
    const { linked, hospital, fields } = filled();
    // The address loses its mark, so a copy of it opens an empty form. A refresh needs it a bit longer.
    history.replaceState(
      { hospital, fields, sheet },
      "",
      location.pathname + hashOf({ at: linked }),
    );
  }

  function setSheet(isOpen: boolean) {
    isSheetOpen = isOpen;
    showSheet(isOpen);
  }

  function leaveSheet() {
    setSheet(false);
    history.back();
  }

  return {
    // `passed` is what a card on another page gave along. It counts only for the visit from that card.
    open: (isNewVisit: boolean, passed: Draft | null) => {
      const fromCard = location.hash === FROM_CARD ? passed : null;
      const draft = isNewVisit ? fromCard : readDraft(history.state);
      if (draft) fill(draft);
      save(!isNewVisit && isSheet());
      if (isSheet()) setSheet(true);
    },

    popped: () => {
      if (isSent) {
        // No step of a report that is sent may bring it back.
        history.replaceState(null, "");
        return;
      }
      setSheet(isSheet());
      // A hospital chosen in the sheet is newer than what this step was left with.
      save();
    },

    // Also when the page goes away, maybe before a save that still waits.
    save: () => {
      if (!isSent) save();
    },
    // Safari refuses more than 100 changes to the history in 30 seconds.
    saveSoon: () => {
      clearTimeout(pause);
      pause = setTimeout(save, SAVE_MS);
    },

    openSheet: () => {
      save();
      history.pushState({ ...history.state, sheet: true }, "");
      setSheet(true);
    },
    leaveSheet,

    sent: () => {
      isSent = true;
      // A save that still waits would bring the report back as not sent.
      clearTimeout(pause);
      history.replaceState(null, "");
      // They may have opened the sheet while it was being sent.
      if (isSheetOpen) leaveSheet();
    },
    // Another report, with some of the answers of the one that was sent.
    another: (draft: Draft) => {
      isSent = false;
      fill(draft);
      save();
    },
  };
}
