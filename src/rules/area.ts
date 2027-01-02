import type { Point } from "./distance.ts";
import { SOUTH } from "./outline.ts";

type Corner = [lat: number, lon: number];

// Rough outlines drawn by hand through the sea and along borders, so nearby islands stay out.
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
  [11.68, 122.97],
  [11.95, 122.8],
  [12.02, 122.2],
  [12.02, 121.7],
  [12.21, 121.65],
  [12.21, 121.3],
  [11.7, 121.25],
  [11.4, 121.4],
  [9.3, 121.5],
  [8.0, 119.0],
  [7.45, 117.5],
  [7.45, 117.1],
  [7.6, 116.7],
  [10, 117],
  [16, 119],
];
const CEBU: Corner[] = [
  [9.38, 123.28],
  [9.38, 123.42],
  [9.6, 123.6],
  [10.05, 123.85],
  [10.19, 124.06],
  [10.23, 124.12],
  [10.25, 124.2],
  [10.5, 124.2],
  [10.5, 124.6],
  [10.86, 124.62],
  [10.86, 124.35],
  [11.05, 124.25],
  [11.55, 124.2],
  [11.55, 123.95],
  [11.4, 123.55],
  [11, 123.58],
  [10.6, 123.62],
  [10.4, 123.53],
  [10.1, 123.36],
  [9.7, 123.27],
];
const DAVAO: Corner[] = [
  [7.91, 126.36],
  [7.91, 126.7],
  [6.2, 126.6],
  [5.2, 125.8],
  [5.2, 125.25],
  [5.5, 125.325],
  [5.59, 125.33],
  [5.62, 125.36],
  [5.8, 125.45],
  [5.93, 125.47],
  [6.06, 125.54],
  [6.14, 125.49],
  [6.23, 125.49],
  [6.34, 125.4],
  [6.49, 125.38],
  [6.52, 125.35],
  [6.45, 125.32],
  [6.43, 125.25],
  [6.46, 125.1],
  [6.53, 125.07],
  [6.69, 125.07],
  [6.78, 125.04],
  [6.85, 125.07],
  [6.87, 125.13],
  [6.86, 125.15],
  [6.96, 125.25],
  [7.02, 125.26],
  [7.03, 125.3],
  [7.11, 125.28],
  [7.17, 125.21],
  [7.36, 125.26],
  [7.41, 125.22],
  [7.49, 125.21],
  [7.53, 125.23],
  [7.54, 125.28],
  [7.55, 125.35],
  [7.62, 125.42],
  [7.79, 125.44],
  [8.01, 125.37],
  [8.01, 125.46],
  [8.07, 125.53],
  [7.97, 125.7],
  [7.97, 125.8],
  [8.01, 125.83],
  [8.0, 125.88],
  [7.96, 125.86],
  [7.94, 125.89],
  [7.955, 126.07],
  [8.0, 126.2],
  [7.94, 126.34],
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

// Panay, Guimaras, Negros and most of Mindanao. A ring inside another one is a hole.
const inSouth = (at: Point) => SOUTH.filter((ring) => inside(at, ring)).length % 2 === 1;

// True in the places we list.
export const isCovered = (at: Point) =>
  [LUZON, CEBU, DAVAO].some((area) => inside(at, area)) || inSouth(at);
