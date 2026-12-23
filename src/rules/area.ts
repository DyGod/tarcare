import type { Point } from "./distance.ts";

type Corner = [lat: number, lon: number];

/** Rough outlines drawn by hand through the sea and along borders, so nearby islands stay out. */
const LUZON: Corner[] = [
  [21.5, 118.5],
  [21.5, 122.8],
  [16.5, 122.8],
  [14.6, 124.7],
  [13.2, 124.7],
  [12.58, 124.2],
  [12.5, 124.11],
  [12.5, 123.95],
  [12.2, 123.95],
  [12.02, 124.1],
  [11.65, 124.15],
  [11.65, 123.3],
  [11.95, 122.8],
  [12.02, 122.2],
  [12.02, 121.7],
  [12.19, 121.65],
  [12.19, 121.3],
  [11.7, 121.25],
  [11.4, 121.4],
  [9.3, 121.5],
  [8.0, 119.0],
  [7.6, 117.3],
  [7.6, 116.7],
  [10, 117],
  [16, 119],
];
const CEBU: Corner[] = [
  [9.38, 123.28],
  [9.38, 123.42],
  [9.6, 123.6],
  [10.05, 123.85],
  [10.17, 124.1],
  [10.5, 124.2],
  [10.5, 124.6],
  [10.87, 124.62],
  [10.87, 124.35],
  [11.05, 124.25],
  [11.4, 124.25],
  [11.4, 123.55],
  [11, 123.6],
  [10.6, 123.62],
  [10.4, 123.53],
  [10.1, 123.36],
  [9.7, 123.27],
];
const DAVAO: Corner[] = [
  [7.7, 125.2],
  [7.7, 125.45],
  [7.97, 125.6],
  [7.97, 126.7],
  [6.2, 126.6],
  [5.2, 125.8],
  [5.2, 125.3],
  [5.75, 125.45],
  [6.3, 125.42],
  [6.5, 125.15],
  [6.72, 125.05],
  [6.87, 125.13],
  [6.98, 125.2],
  [7.3, 125.2],
];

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

/** True in Luzon, Cebu and the Davao Region, the places we list. */
export const isCovered = (at: Point) => [LUZON, CEBU, DAVAO].some((area) => inside(at, area));
