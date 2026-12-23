import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { hmoOf } from "../src/rules/hmos.ts";
import { findNearby, isObject, isPoint } from "../src/rules/nearby.ts";
import type { ReportAnswer } from "../src/rules/report.ts";
import {
  isEnough,
  MOST_SHOWN,
  MOST_TYPED,
  rankSpots,
  readTyped,
  type FoundSpot,
  type SpotsAnswer,
  type Typed,
} from "../src/rules/spots.ts";
import { remembered } from "./known.ts";
import { limited } from "./limit.ts";
import { takeReport, type ReportEnv } from "./report.ts";

const app = new Hono<{ Bindings: ReportEnv }>();

const known = remembered();

app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
});
app.use("/api/*", limited);

// The location and the HMO come in the body because addresses end up in logs. Never log them here.
app.post("/api/nearby", bodyLimit({ maxSize: 1024 }), async (c) => {
  const at: unknown = await c.req.json().catch(() => null);
  if (!isPoint(at)) return c.json({ error: "Send a location as lat and lon." }, 400);
  const wanted = "hmo" in at ? hmoOf(at.hmo) : undefined;
  if (wanted === null)
    return c.json({ error: "Send an HMO we know as hmo, or leave it out." }, 400);
  const { places, checkedFor } = await known(c.env.DB, c.executionCtx);
  const checked = wanted && checkedFor.get(wanted.id);
  return c.json(
    findNearby(
      at,
      places.map((place) => ({ ...place, checked: checked?.get(place.id) ?? null })),
      "except" in at && typeof at.except === "number" ? at.except : undefined,
    ),
  );
});

/** Every word must be there, in any order. Words hold only letters and digits, so quotes are safe. */
const matching = ({ whole, last }: Typed) =>
  [
    ...whole.map((word) => `"${word}"`),
    `(${last.map((start) => `"${start}" *`).join(" OR ")})`,
  ].join(" AND ");
/** Rows are stored most important first, so the first ones found are the ones worth ranking. */
const FIND_SPOTS =
  "SELECT rowid AS id, keys, name, area, tier, kind, place, lat, lon FROM spots WHERE spots MATCH ? ORDER BY rowid LIMIT 100";

// Like a location, what someone types is used once and never logged.
app.post("/api/places", bodyLimit({ maxSize: 1024 }), async (c) => {
  const asked: unknown = await c.req.json().catch(() => null);
  const text = isObject(asked) ? asked.text : null;
  if (typeof text !== "string" || text.length > MOST_TYPED || !isEnough(text))
    return c.json({ error: "Send at least 2 letters as text." }, 400);
  const typed = readTyped(text);
  const only = isObject(asked) && asked.only === "hospitals" ? "kind : hospital AND " : "";
  const find = async (match: string) =>
    (
      await c.env.DB.prepare(FIND_SPOTS)
        .bind(only + match)
        .all<FoundSpot & { id: number }>()
    ).results;
  const words = matching(typed);
  // Names come first, or every barangay in Rizal would push out the towns called Rizal.
  const named = await find(`keys : (${words})`);
  const around = named.length < MOST_SHOWN ? await find(`{keys area_keys} : (${words})`) : [];
  const found = new Map([...named, ...around].map(({ id, ...spot }) => [id, spot]));
  return c.json({ spots: rankSpots(typed, [...found.values()]) } satisfies SpotsAnswer);
});

app.post(
  "/api/report",
  bodyLimit({
    // Room for a long link and what Turnstile sends.
    maxSize: 8192,
    onError: (c) =>
      c.json({ problems: { form: "This report is too long." } } satisfies ReportAnswer, 413),
  }),
  async (c) => {
    // Another website can only send this type with our permission, which we never give.
    if (!c.req.header("Content-Type")?.startsWith("application/json"))
      return c.json({ error: "Send JSON." }, 415);
    return c.json(...(await takeReport(await c.req.json().catch(() => null), c.env)));
  },
);

// An address with no file also ends up here. If Cloudflare sent the 404 page itself, it would add the
// headers for /_astro/. In the first seconds of a deploy, before a new script is there, a phone
// would then keep "not found" for a year in its place.
app.notFound(async (c) => {
  if (c.req.path.startsWith("/api/")) return c.json({ error: "Not found." }, 404);
  const page = await c.env.ASSETS.fetch(new URL("/404", c.req.url));
  const { body, headers } = new Response(page.body, page);
  headers.set("Cache-Control", "no-store");
  return new Response(body, { status: 404, headers });
});
app.onError((error, c) => {
  if (error instanceof HTTPException) return error.getResponse();
  console.error(error.name);
  return c.json({ error: "Something went wrong." }, 500);
});

export default app;
