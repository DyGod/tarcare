import { isCovered } from "./area.ts";
import { distanceKm, type Point } from "./distance.ts";
import { REACH_KM, type Place } from "./nearby.ts";

// Whether the HMO a person picked can be had near them. Only this word is counted, never where it was.
export type Found = "near" | "far" | "none" | "no-hmo";

export const NEAR_KM = 5;

// Takes every place we have, and looks only at hospitals that list the HMO, because the 20 that an answer
// shows are no measure of what is in reach. A distance of exactly 5 or 50 km goes to the closer word,
// as in `findNearby`. `except` is a place they already know, which is not a new one.
export function foundOf(at: Point, every: Place[], hasHmo: boolean, except?: number): Found {
  if (!hasHmo) return "no-hmo";
  if (!isCovered(at)) return "none";
  let closest = Infinity;
  for (const place of every) {
    if (place.kind !== "hospital" || place.checked === null || place.id === except) continue;
    closest = Math.min(closest, distanceKm(at, place));
  }
  if (closest <= NEAR_KM) return "near";
  return closest <= REACH_KM ? "far" : "none";
}
