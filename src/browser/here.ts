import type { Point } from "../rules/distance.ts";

// Opened over plain HTTP, the browser gives no location, and others on the same Wi-Fi could read what
// is typed. Localhost counts as secure.
if (!isSecureContext) location.replace(location.href.replace(/^http:/, "https:"));

export const GIVE_UP_MS = 15_000;

export const locate = () =>
  new Promise<Point>((done, fail) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        done({ lat: coords.latitude, lon: coords.longitude });
      },
      // A GeolocationPositionError is not an Error, so its code is kept as the cause.
      ({ code, message }) => {
        fail(new Error(message, { cause: code }));
      },
      { timeout: GIVE_UP_MS, maximumAge: 60_000 },
    );
  });

// Not every browser can tell, and Safari may say that it would ask. That counts as not allowed.
export async function isLocationAllowed() {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state === "granted";
  } catch {
    return false;
  }
}
