import type { Point } from "../rules/distance.ts";
import { GIVE_UP_MS } from "./waits.ts";

// Opened over plain HTTP, the browser gives no location, and others on the same Wi-Fi could read what
// is typed. Localhost counts as secure.
if (!isSecureContext) location.replace(location.href.replace(/^http:/, "https:"));

// It fails with why as the cause: "late" when the phone took too long, or else "refused".
export const locate = () =>
  new Promise<Point>((done, fail) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        done({ lat: coords.latitude, lon: coords.longitude });
      },
      ({ code, message, TIMEOUT }) => {
        fail(new Error(message, { cause: code === TIMEOUT ? "late" : "refused" }));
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
