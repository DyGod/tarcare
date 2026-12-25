import type { MiddlewareHandler } from "hono";

// One home or phone can use every address that starts with the first half of an IPv6 address.
export function networkOf(address: string): string {
  if (!address.includes(":")) return address;
  const [start = ""] = address.split("::");
  return start.split(":").slice(0, 4).join(":");
}

// Covers every address of the API, so a new one cannot be forgotten. The network is only counted in
// Cloudflare's memory for a minute. We never store or log it.
export const limited: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const { path } = c.req;
  const { LOOKS, REPORTS, TOTALS } = c.env;
  const counter = path === "/api/report" ? REPORTS : path === "/api/tap" ? TOTALS : LOOKS;
  const network = networkOf(c.req.header("CF-Connecting-IP") ?? "");
  // Each address has its own count, so typing a place never uses up the nearest ER. When counting
  // fails, people still get their answer.
  const { success } = await counter
    .limit({ key: `${path} ${network}` })
    .catch(() => ({ success: true }));
  if (success) return next();
  c.header("Retry-After", "60");
  return c.json({ error: "Too many requests from your network. Wait a minute." }, 429);
};
