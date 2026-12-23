export interface Point {
  lat: number;
  lon: number;
}

const EARTH_KM = 6371;
const RADIANS = Math.PI / 180;

/** Straight-line distance. The road is always longer. */
export function distanceKm(a: Point, b: Point): number {
  const dLat = (b.lat - a.lat) * RADIANS;
  const dLon = (b.lon - a.lon) * RADIANS;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * RADIANS) * Math.cos(b.lat * RADIANS) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

/** To 50 m, and from 1 km to 100 m. Our positions are not more exact than that. */
export const roundKm = (km: number) =>
  km < 0.975 ? Math.max(1, Math.round(km * 20)) / 20 : Number(km.toFixed(1));

/** The space in it never breaks, so a number is not cut off from its unit. */
export function formatKm(km: number): string {
  const round = roundKm(km);
  return round < 1 ? `${Math.round(round * 1000)}\u00a0m` : `${round.toFixed(1)}\u00a0km`;
}
