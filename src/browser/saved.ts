import { hmoOf } from "../rules/hmos.ts";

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
