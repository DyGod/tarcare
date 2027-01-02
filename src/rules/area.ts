import type { Point } from "./distance.ts";
import { PHILIPPINES } from "./outline.ts";

type Corner = [lat: number, lon: number];

function inside({ lat, lon }: Point, corners: Corner[]): boolean {
  // An odd number of edges to the east means the point is inside.
  let odd = false;
  let previous = corners.at(-1);
  for (const corner of corners) {
    if (previous) {
      const [lat1, lon1] = previous;
      const [lat2, lon2] = corner;
      if (lat1 > lat !== lat2 > lat && lon < lon1 + ((lat - lat1) / (lat2 - lat1)) * (lon2 - lon1))
        odd = !odd;
    }
    previous = corner;
  }
  return odd;
}

// True in the Philippines, also on the sea between its islands.
export const isCovered = (at: Point) => PHILIPPINES.some((area) => inside(at, area));
