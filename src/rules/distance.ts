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

/** The smallest box of degrees that holds everything within `km`. */
export function boxAround({ lat, lon }: Point, km: number) {
  const dLat = km / (EARTH_KM * RADIANS);
  const dLon = dLat / Math.cos((Math.abs(lat) + dLat) * RADIANS);
  return { south: lat - dLat, north: lat + dLat, west: lon - dLon, east: lon + dLon };
}

/** The space in it never breaks, so a number is not cut off from its unit. */
export function formatKm(km: number): string {
  return km < 0.975
    ? `${Math.max(50, Math.round(km * 20) * 50)}\u00a0m`
    : `${km.toFixed(1)}\u00a0km`;
}
