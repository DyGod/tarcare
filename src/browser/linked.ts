import { pageOf } from "../rules/hospital.ts";
import { GIVE_UP_MS, ServerFault } from "./page.ts";

/** What stands in for its name until we have read it. */
export const CAME_FROM = "the hospital you came from";

/**
 * The hospital that a link from its own page names, read from that page. So a link that someone made
 * up can never show one name and mean another place. Null when we have no such hospital. It fails
 * without a signal, unless the browser still has the page, which they just had open.
 */
export async function linkedHospital(place: number): Promise<unknown> {
  const response = await fetch(pageOf(place), {
    cache: "force-cache",
    signal: AbortSignal.timeout(GIVE_UP_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new ServerFault();
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  return JSON.parse(page.querySelector("main")?.dataset.spot ?? "null");
}
