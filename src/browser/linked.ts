import { linkedIn, pageOf } from "../rules/hospital.ts";
import { GIVE_UP_MS } from "./page.ts";

/**
 * The hospital that a link from its own page names, read from that page. So a link that someone made
 * up can never show one name and mean another place. Null when there is none, or no signal.
 */
export async function linkedHospital(hash: string): Promise<unknown> {
  const place = linkedIn(hash);
  if (place === null) return null;
  try {
    const response = await fetch(pageOf(place), { signal: AbortSignal.timeout(GIVE_UP_MS) });
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    return JSON.parse(page.querySelector("main")?.dataset.spot ?? "null");
  } catch {
    return null;
  }
}
