import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { isSlug, numberIn } from "../src/rules/address.ts";
import { findSlug, findTyped, type RunQuery } from "../src/rules/find-spots.ts";
import { foundOf } from "../src/rules/found.ts";
import { hmoOf } from "../src/rules/hmos.ts";
import { findNearby, isObject, isPoint } from "../src/rules/nearby.ts";
import type { ReportAnswer } from "../src/rules/report.ts";
import { isEnough, MOST_TYPED, type SpotsAnswer } from "../src/rules/spots.ts";
import { isTap } from "../src/rules/taps.ts";
import { remembered } from "./known.ts";
import { limited } from "./limit.ts";
import { takeReport, type ReportEnv } from "./report.ts";
import { addOne } from "./totals.ts";

const app = new Hono<{ Bindings: ReportEnv }>();

const known = remembered();

// What the status of the answer to a report says of the form. The 429 of the limit never gets here.
const STEP_OF: Partial<Record<number, "sent" | "refused">> = {
  200: "sent",
  403: "refused",
  503: "refused",
};

app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
});
// Another website can only send this type with our permission, which we never give. This comes before
// the limits, or that website could use up those of its visitors, also for the nearest ER.
app.use("/api/*", async (c, next) =>
  c.req.header("Content-Type")?.startsWith("application/json")
    ? next()
    : c.json({ error: "Send JSON." }, 415),
);
app.use("/api/*", limited);

// The location and the HMO come in the body because addresses end up in logs. Never log them here.
app.post("/api/nearby", bodyLimit({ maxSize: 1024 }), async (c) => {
  const at: unknown = await c.req.json().catch(() => null);
  if (!isPoint(at)) return c.json({ error: "Send a location as lat and lon." }, 400);
  const wanted = "hmo" in at ? hmoOf(at.hmo) : undefined;
  if (wanted === null)
    return c.json({ error: "Send an HMO we know as hmo, or leave it out." }, 400);
  const { places, checkedFor, areas } = await known(c.env.DB, c.executionCtx);
  const checked = wanted && checkedFor.get(wanted.id);
  const every = places.map((place) => ({ ...place, checked: checked?.get(place.id) ?? null }));
  const except = "except" in at && typeof at.except === "number" ? at.except : undefined;
  const answer = findNearby(at, every, except);
  // All of it comes after the answer, also what is worked out, so that nothing here can break it.
  c.executionCtx.waitUntil(
    addOne(c.env, "searches", () => [
      wanted?.id ?? "none",
      (answer.er && areas.get(answer.er.id)) ?? "none",
      foundOf(at, every, wanted !== undefined, except),
    ]),
  );
  return c.json(answer);
});

app.post("/api/tap", bodyLimit({ maxSize: 64 }), async (c) => {
  const tap: unknown = await c.req.json().catch(() => null);
  if (!isTap(tap)) return c.json({ error: "Send the kind of a tap and of its page." }, 400);
  c.executionCtx.waitUntil(addOne(c.env, "taps", () => [tap.kind, tap.page]));
  return c.body(null, 204);
});

// Once for each visit of the form of a report, so that we know how many go on to send it.
app.post("/api/opened", bodyLimit({ maxSize: 64 }), async (c) => {
  if ((await c.req.json().catch(() => null)) !== "opened")
    return c.json({ error: 'Send "opened".' }, 400);
  c.executionCtx.waitUntil(addOne(c.env, "opened"));
  return c.body(null, 204);
});

const queryOn =
  (db: D1Database): RunQuery =>
  async (query, value) =>
    (await db.prepare(query).bind(value).all()).results;

// Like a location, what someone types is used once and never logged.
app.post("/api/places", bodyLimit({ maxSize: 1024 }), async (c) => {
  const asked: unknown = await c.req.json().catch(() => null);
  const { text, only, slug } = isObject(asked) ? asked : {};
  if (slug !== undefined) {
    if (typeof slug !== "string" || !isSlug(slug))
      return c.json({ error: "Send what an address calls a place as slug." }, 400);
    const place = numberIn(slug);
    if (place === null) return c.json(await findSlug(queryOn(c.env.DB), slug));
    // One that has two buildings is only once among the spots, and each building has its own number.
    const { places } = await known(c.env.DB, c.executionCtx);
    const spots = places
      .filter(({ id }) => id === place)
      .map(({ name, town: area, lat, lon }) => {
        return { name, area, slug, kind: "hospital" as const, place, lat, lon };
      });
    return c.json({ spots } satisfies SpotsAnswer);
  }
  if (typeof text !== "string" || text.length > MOST_TYPED || !isEnough(text))
    return c.json({ error: "Send at least 2 letters as text." }, 400);
  return c.json(await findTyped(queryOn(c.env.DB), text, only === "hospitals"));
});

app.post(
  "/api/report",
  bodyLimit({
    // Room for a long link and what Turnstile sends.
    maxSize: 8192,
    onError: (c) =>
      c.json({ problems: { form: "This update is too long." } } satisfies ReportAnswer, 413),
  }),
  async (c) => {
    const sent: unknown = await c.req.json().catch(() => null);
    const [answer, status] = await takeReport(sent, c.env, new URL(c.req.url).hostname);
    // A mistake that the person can correct (400) is neither. Nor is a failure of ours or of Turnstile
    // (500), which says nothing about whether it was a robot.
    const step = STEP_OF[status];
    if (step) c.executionCtx.waitUntil(addOne(c.env, step));
    return c.json(answer, status);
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
