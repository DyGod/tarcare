import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Point } from "../rules/distance.ts";
import { hmoOf } from "../rules/hmos.ts";
import { statusOf, type Last, type Named, type Unnamed } from "../rules/last.ts";
import type { NearbyPlace } from "../rules/nearby.ts";
import type { Spot } from "../rules/spots.ts";
import { searchIn, type Seen } from "./search.ts";
import type { Step } from "./steps.ts";

const PASIG = { lat: 14.5605, lon: 121.0765 };
const ICARE = hmoOf("icare");
const HOSPITAL: NearbyPlace = {
  ...{ id: 652, name: "Pasig General", kind: "hospital", level: 2, town: "Pasig", phone: null },
  ...{ checked: "2026-12-01", lat: 14.57, lon: 121.08, km: 1.1 },
};
const ANSWER = { covered: true, places: [HOSPITAL], er: HOSPITAL, infirmary: null };
const OUTSIDE = { covered: false, places: [], er: null, infirmary: null };
const CUBAO: Spot = {
  ...{ name: "Cubao", area: "Quezon City, Metro Manila", slug: "cubao,quezon-city" },
  ...{ kind: "place", lat: 14.62, lon: 121.05 },
};
const CUBAO_LINK: Unnamed = { typed: "cubao, quezon city", slug: CUBAO.slug };
const LAST: Last = {
  at: "2026-12-29T01:00:00Z",
  hmo: "maxicare",
  spot: { name: "Baguio", area: "Benguet", slug: "baguio" },
  answer: { covered: true, places: [HOSPITAL], er: HOSPITAL, infirmary: null },
};

const json =
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(Response.json(body, { status }));
const noSignal = () => Promise.reject(new TypeError("Failed to fetch"));
const never = () => new Promise<never>(() => undefined);

const RESULTS: Step = {
  ...{ step: "near", hmo: "icare", linked: false, spot: null, er: false, fills: false },
  ...{ why: "", chosen: 7, map: false, choice: null },
};

// A phone, its signal and what it was shown.
function phone(last: Last | null = null, er = false) {
  const signal: Record<string, () => Promise<Response>> = {
    "/": json({}),
    "/api/nearby": json(ANSWER),
    "/api/places": json({ spots: [CUBAO] }),
  };
  const seen: Seen[] = [];
  const named: (Named | Unnamed)[] = [];
  const sent: [address: string, body: unknown][] = [];
  const saved: [last: Last, chosen: number][] = [];
  const offered: (string | null)[] = [];
  const typeInstead: string[] = [];
  const over = new AbortController();
  const has = { last, locate: (): Promise<Point> => Promise.resolve(PASIG) };
  const now = { ...RESULTS, er };
  vi.stubGlobal("fetch", (address: string, { body }: RequestInit) => {
    sent.push([address, typeof body === "string" ? JSON.parse(body) : null]);
    return signal[address]?.() ?? noSignal();
  });
  const search = searchIn({
    steps: {
      now,
      takeName: (spot) => {
        named.push(spot);
        return !statusOf(spot);
      },
      typeInstead: (why) => typeInstead.push(why),
    },
    locate: () => has.locate(),
    savedLast: () => has.last,
    saveLast: (...all) => saved.push(all),
    show: (one) => seen.push(one),
    offer: (kept) => offered.push(kept && kept.why),
  });
  return {
    ...{ has, now, signal, seen, named, sent, saved, offered, typeInstead, over, search },
    look: (spot: Named | Unnamed) => search.look(er ? null : ICARE, spot, over.signal),
    screens: () => seen.map((one) => ("text" in one ? [one.screen, one.text] : [one.screen])),
    newest: () => {
      const one = seen.at(-1);
      if (!one) throw new Error("Nothing was shown.");
      return one;
    },
  };
}
type Phone = ReturnType<typeof phone>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("finds hospitals", () => {
  test("near the phone, on one waiting screen, and saves no exact position", async () => {
    const one = phone();
    await one.look("here");
    expect(one.screens()).toEqual([
      ["wait", "Finding you"],
      ["wait", "Finding hospitals"],
      ["results"],
    ]);
    // The title would take the focus again.
    expect(one.seen.map((seen) => seen.screen === "wait" && seen.isNew)).toEqual([
      true,
      false,
      false,
    ]);
    expect(one.sent).toEqual([["/api/nearby", { ...PASIG, hmo: "icare" }]]);
    expect(one.newest()).toMatchObject({ at: PASIG, results: { hmo: ICARE, isSaved: false } });
    expect(one.saved).toMatchObject([[{ hmo: "icare", spot: "here" }, 7]]);
    expect(JSON.stringify(one.saved)).not.toContain(String(PASIG.lat));
    expect(one.offered).toEqual([null]);
  });

  test("near a place from the list without looking it up, and near one of a link after that", async () => {
    const one = phone();
    const chosen = one.search.choose(CUBAO);
    expect(chosen).toEqual({ name: "Cubao", area: CUBAO.area, slug: CUBAO.slug });
    await one.look(chosen);
    expect(one.sent.map(([address]) => address)).toEqual(["/api/nearby"]);
    expect(one.seen[0]).toMatchObject({ text: "Finding hospitals", spot: chosen, isNew: true });
    expect(one.search.choose({ ...CUBAO, shared: 1 })).toEqual({ ...chosen, shared: 1 });

    const other = phone();
    await other.look(CUBAO_LINK);
    expect(other.sent).toEqual([
      ["/api/places", { slug: CUBAO.slug }],
      ["/api/nearby", { lat: CUBAO.lat, lon: CUBAO.lon, hmo: "icare" }],
    ]);
    expect(other.named).toEqual([chosen]);
    expect(other.seen).toMatchObject([
      { text: "Finding the place", spot: CUBAO_LINK, isNew: true },
      { text: "Finding hospitals", spot: chosen, isNew: true },
      { screen: "results" },
    ]);
    expect(other.newest()).toMatchObject({ results: { spot: chosen } });
  });

  test("a place without a name or a position is looked up, whichever of the two we have", async () => {
    // After a refresh there is a name, and the page no longer knows where it is.
    const refreshed = phone();
    const chosen = phone().search.choose(CUBAO);
    vi.stubGlobal("fetch", vi.fn(noSignal));
    await refreshed.look(chosen);
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe("/api/places");
    // A link can name the place that was just chosen.
    const one = phone();
    one.search.choose(CUBAO);
    await one.look(CUBAO_LINK);
    expect(one.newest()).toMatchObject({ screen: "results", results: { spot: chosen } });
  });

  test("near a hospital, and leaves that one out only for who wants others", async () => {
    const at = { ...CUBAO, name: "Pasig General", slug: "652", kind: "hospital" as const };
    for (const others of [true, undefined]) {
      const one = phone();
      one.signal["/api/places"] = json({ spots: [at] });
      await one.look({
        typed: "the hospital in this link",
        slug: "652",
        ...(others && { others }),
      });
      expect(one.screens()[0]).toEqual(["wait", "Finding the hospital"]);
      expect(one.sent[1]?.[1]).toEqual({
        ...{ lat: at.lat, lon: at.lon, hmo: "icare" },
        ...(others && { except: 652 }),
      });
    }
  });

  test("the nearest ER, and says no HMO", async () => {
    const one = phone(null, true);
    await one.look("here");
    expect(one.sent).toEqual([["/api/nearby", PASIG]]);
    expect(one.saved).toMatchObject([[{ hmo: null }, 7]]);
  });

  test("but saves when they chose it, and not when the answer came", async () => {
    const one = phone();
    const looking = one.look("here");
    one.now.chosen = 99;
    await looking;
    expect(one.saved[0]?.[1]).toBe(7);
  });
});

test.each([
  ["unknown", undefined],
  ["shared", true],
])("a place of a link that is %s is not searched for", async (status, named) => {
  const one = phone();
  one.signal["/api/places"] = json({ spots: [], named });
  await one.look(CUBAO_LINK);
  expect(one.named).toEqual([{ ...CUBAO_LINK, status }]);
  expect(one.sent).toHaveLength(1);
  expect(one.screens()).toEqual([["wait", "Finding the place"]]);
});

test("outside our area another place may help, and the last results stay", async () => {
  const one = phone(LAST);
  one.signal["/api/nearby"] = json(OUTSIDE);
  await one.look("here");
  expect(one.newest()).toMatchObject({ screen: "problem", next: "elsewhere" });
  expect(one.saved).toEqual([]);
  expect(one.offered).toEqual([null]);
});

describe("when it goes wrong", () => {
  test.each([
    ["no signal", noSignal, "No connection"],
    ["our own fault", json({ error: "Broken." }, 500), "Something went wrong"],
    [
      "text that is no answer",
      () => Promise.resolve(new Response("<html>")),
      "Something went wrong",
    ],
    ["too many requests", json({}, 429), "Too busy right now"],
  ])("%s says so, and shows the last results when there are any", async (_, answer, title) => {
    for (const address of ["/api/places", "/api/nearby"]) {
      const one = phone();
      one.signal[address] = answer;
      await one.look(CUBAO_LINK);
      expect(one.newest()).toMatchObject({ screen: "problem", title, next: "again" });

      const other = phone(LAST);
      other.signal[address] = answer;
      await other.look(CUBAO_LINK);
      expect(other.newest()).toMatchObject({
        screen: "last",
        kept: { why: title, last: LAST, hmo: { id: "maxicare" } },
        asked: { hmo: ICARE },
      });
      expect(other.offered.at(-1)).toBe(title);
    }
  });

  test("who wants only the nearest ER gets that of the last results, whatever they were for", async () => {
    const one = phone(LAST, true);
    one.signal["/api/nearby"] = noSignal;
    await one.look("here");
    expect(one.newest()).toMatchObject({
      screen: "last",
      kept: { hmo: null },
      asked: { hmo: null },
    });
  });

  test.each([
    ["refused", "Location is off. Type a place instead."],
    ["late", "We could not find you. Type a place instead."],
  ])("a location that is %s leads to typing", async (cause, why) => {
    for (const last of [null, LAST]) {
      const one = phone(last);
      one.has.locate = () => Promise.reject(new Error("No.", { cause }));
      await one.look("here");
      expect(one.typeInstead).toEqual([why]);
      // Only the last results would be of more use, so without any nobody waits for the check.
      expect(one.sent.map(([address]) => address)).toEqual(last ? ["/"] : []);
    }
  });

  test("without a location and a signal, the last results show, because typing needs one too", async () => {
    const one = phone(LAST);
    one.has.locate = () => Promise.reject(new Error("No.", { cause: "refused" }));
    one.signal["/"] = noSignal;
    await one.look("here");
    expect(one.typeInstead).toEqual([]);
    expect(one.newest()).toMatchObject({ screen: "last", kept: { why: "No connection" } });
  });
});

describe("when it takes long", () => {
  const slowAt = {
    "the phone": (one: Phone) => (one.has.locate = never),
    "the place": (one: Phone) => (one.signal["/api/places"] = never),
    "the hospitals": (one: Phone) => (one.signal["/api/nearby"] = never),
  };
  test.each(Object.entries(slowAt))("%s, other ways show after 5 seconds", async (what, slow) => {
    const one = phone();
    slow(one);
    void one.look(what === "the place" ? CUBAO_LINK : "here");
    await wait(4_999);
    expect(one.newest().screen).toBe("wait");
    await wait(1);
    expect(one.newest()).toMatchObject({
      ...{ screen: "slow", takeLast: null },
      // Another place would wait for the same hospitals.
      canType: what !== "the hospitals",
    });
  });

  test("the last results can take its place, and a late answer then changes nothing", async () => {
    const one = phone(LAST);
    let answer: (response: Response) => void = () => undefined;
    one.signal["/api/nearby"] = () => new Promise((done) => (answer = done));
    const looking = one.look("here");
    await wait(5_000);
    const slow = one.newest();
    if (slow.screen !== "slow") throw new Error("It is not slow yet.");
    slow.takeLast?.();
    expect(one.newest()).toMatchObject({
      ...{ screen: "last", kept: { why: "Still waiting" } },
      asked: { hmo: ICARE, spot: "here" },
    });
    const { length } = one.seen;
    answer(Response.json(ANSWER));
    await looking;
    expect([one.seen.length, one.saved]).toEqual([length, []]);
  });

  test("someone who went on before that hears nothing of it", async () => {
    const one = phone();
    one.has.locate = never;
    void one.look("here");
    one.over.abort();
    await wait(60_000);
    expect(one.screens()).toEqual([["wait", "Finding you"]]);
  });

  test("an answer in time leaves no message for later", async () => {
    const one = phone();
    await one.look(CUBAO_LINK);
    const { length } = one.seen;
    await wait(60_000);
    expect(one.seen).toHaveLength(length);
  });
});

test.each(["/api/places", "/api/nearby", "the phone", "the signal"])(
  "once they went on, a late answer of %s changes nothing, good or bad",
  async (what) => {
    for (const isGood of [true, false]) {
      const one = phone(LAST);
      let before = 0;
      const late =
        <T>(good: () => Promise<T>) =>
        () => {
          one.over.abort();
          before = one.seen.length;
          return isGood ? good() : noSignal();
        };
      const refuse = () => Promise.reject(new Error("No.", { cause: "refused" }));
      if (what === "the phone") one.has.locate = late(() => Promise.resolve(PASIG));
      else if (what === "the signal") {
        one.has.locate = refuse;
        one.signal["/"] = late(json({}));
      } else {
        const good = one.signal[what];
        if (good) one.signal[what] = late(good);
      }
      await one.look(what.startsWith("/") ? CUBAO_LINK : "here");
      await wait(60_000);
      expect(one.newest().screen, String(isGood)).toBe("wait");
      // Nor does it go on to the next wait, which would send where they are.
      expect(one.seen, String(isGood)).toHaveLength(before);
      expect([one.saved, one.offered, one.typeInstead]).toEqual([[], [], []]);
      if (what === "/api/places") expect(one.named).toEqual([]);
    }
  },
);

test("the last results show when asked for, and it says when there are none", () => {
  const one = phone();
  expect(one.search.showLast()).toBe(false);
  one.has.last = LAST;
  expect(one.search.showLast()).toBe(true);
  // They are for just what was asked, so nothing says otherwise.
  expect(one.seen).toMatchObject([
    { kept: { why: "No connection" }, asked: { hmo: { id: LAST.hmo }, spot: LAST.spot } },
  ]);
});

test("the start offers the last results only without a signal", async () => {
  const one = phone();
  await one.search.checkSignal();
  expect(one.sent).toEqual([]);
  one.has.last = LAST;
  await one.search.checkSignal();
  expect(one.offered).toEqual([]);
  one.signal["/"] = noSignal;
  await one.search.checkSignal();
  expect(one.offered).toEqual(["No connection"]);
});
