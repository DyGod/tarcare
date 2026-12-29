import type { MiddlewareHandler } from "hono";

// One home or phone can use every address that starts with the first half of an IPv6 address.
export function networkOf(address: string): string {
  if (!address.includes(":")) return address;
  const [start = ""] = address.split("::");
  return start.split(":").slice(0, 4).join(":");
}

// When counting fails, people still get their answer.
const hasRoom = async (counter: RateLimit, key: string) =>
  (await counter.limit({ key }).catch(() => ({ success: true }))).success;

// Covers every address of the API, so a new one cannot be forgotten. The network is only counted in
// Cloudflare's memory for a minute. We never store or log it.
export const limited: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const { path } = c.req;
  const { LOOKS, PLACES, ALL_PLACES, REPORTS, TAPS } = c.env;
  // A tap and an opened form each write a row, so both have a low limit, with a key of their own.
  const own =
    { "/api/places": PLACES, "/api/report": REPORTS, "/api/tap": TAPS, "/api/opened": TAPS }[
      path
    ] ?? LOOKS;
  const network = networkOf(c.req.header("CF-Connecting-IP") ?? "");
  // Each address has its own count, so typing a place never uses up the nearest ER.
  const allowed =
    (await hasRoom(own, `${path} ${network}`)) &&
    // Each search reads many rows. One network over its own limit does not use up that of everyone.
    (path !== "/api/places" || (await hasRoom(ALL_PLACES, "places")));
  if (allowed) return next();
  c.header("Retry-After", "60");
  return c.json({ error: "Too many requests. Wait a minute." }, 429);
};
