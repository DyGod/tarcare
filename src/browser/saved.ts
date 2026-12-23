import { hmoOf } from "../rules/hmos.ts";
import { isObject } from "../rules/nearby.ts";

const HMO = "hmo";

/** The HMO kept on this phone. What was saved can be old, broken or out of reach. */
export function savedHmo(): string | null {
  try {
    return hmoOf(localStorage.getItem(HMO))?.id ?? null;
  } catch {
    return null;
  }
}

export function saveHmo(id: string) {
  try {
    localStorage.setItem(HMO, id);
  } catch {
    // Storage can be blocked or full. The choice then lasts until the tab is closed.
  }
}

/** A report that is not sent yet. */
export interface Draft {
  hospital: Hospital | null;
  /** What each other field of the form holds, by name. */
  fields: Record<string, string>;
}
export interface Hospital {
  place: number;
  name: string;
  area: string;
}

const isHospital = (value: unknown): value is Hospital =>
  isObject(value) &&
  typeof value.place === "number" &&
  typeof value.name === "string" &&
  typeof value.area === "string";

export function readDraft(value: unknown): Draft | null {
  if (!isObject(value) || !isObject(value.fields)) return null;
  const fields = Object.entries(value.fields).filter(
    (field): field is [string, string] => typeof field[1] === "string",
  );
  return {
    hospital: isHospital(value.hospital) ? value.hospital : null,
    fields: Object.fromEntries(fields),
  };
}

const DRAFT = "report";

/** Takes the hospital and the HMO to the next page, without putting them in its address. */
export function passDraft(draft: Draft) {
  try {
    sessionStorage.setItem(DRAFT, JSON.stringify(draft));
  } catch {
    // The form then opens empty.
  }
}

/** Only once, so that the form is empty for someone who comes back another way. */
export function takeDraft(): Draft | null {
  try {
    const draft: unknown = JSON.parse(sessionStorage.getItem(DRAFT) ?? "null");
    sessionStorage.removeItem(DRAFT);
    return readDraft(draft);
  } catch {
    return null;
  }
}
