import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { boxAround } from "../src/rules/distance.ts";
import { isPoint, nearby, REACH_KM, type Place } from "../src/rules/nearby.ts";

interface PlaceRow {
  id: number;
  name: string;
  kind: Place["kind"];
  level: number | null;
  town: string;
  phone_show: string | null;
  phone_dial: string | null;
  lat: number;
  lon: number;
}

const toPlace = ({ phone_show: show, phone_dial: dial, ...row }: PlaceRow): Place => ({
  ...row,
  phone: show && dial ? { show, dial } : null,
});

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
});

// The location comes in the body because addresses end up in logs. Never log it here either.
app.post("/api/nearby", bodyLimit({ maxSize: 1024 }), async (c) => {
  const at: unknown = await c.req.json().catch(() => null);
  if (!isPoint(at)) return c.json({ error: "Send a location as lat and lon." }, 400);
  const { south, north, west, east } = boxAround(at, REACH_KM);
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM places WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?",
  )
    .bind(south, north, west, east)
    .all<PlaceRow>();
  return c.json(nearby(results.map(toPlace), at));
});

app.notFound((c) => c.json({ error: "Not found." }, 404));
app.onError((error, c) => {
  if (error instanceof HTTPException) return error.getResponse();
  console.error(error.name);
  return c.json({ error: "Something went wrong." }, 500);
});

export default app;
