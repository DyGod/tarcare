import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Named, Unnamed } from "../rules/last.ts";
import { stepsIn } from "./steps.ts";

const CUBAO: Named = {
  name: "Cubao",
  area: "Quezon City, Metro Manila",
  slug: "cubao,quezon-city",
};
const BAGUIO: Named = { name: "Baguio", area: "Benguet", slug: "baguio" };
const NAMED: Record<string, Named> = { "cubao,quezon-city": CUBAO, baguio: BAGUIO };

// Each choice has a time of its own, as with a person.
let clock = 0;
beforeEach(() => {
  vi.spyOn(Date, "now").mockImplementation(() => (clock += 1_000));
});
afterEach(() => {
  vi.restoreAllMocks();
});

// What runs after a tap: a look-up, and then Back.
const settled = () => new Promise((done) => setTimeout(done, 5));

// A tab that keeps its history as a browser does. What is in it survives a refresh.
function tab(address: string, own = "/", { savedHmo = "", isAllowed = false } = {}) {
  const at = (path: string) => new URL(path, "https://tarcare.com");
  const kept: { state: unknown; url: URL }[] = [{ state: null, url: at(address) }];
  let index = 0;
  const here = () => {
    const entry = kept[index];
    if (!entry) throw new Error("Left the site.");
    return entry;
  };
  const entryOf = (state: unknown, path: string | URL | null | undefined) => ({
    state: structuredClone(state),
    url: new URL(path ?? "", here().url),
  });
  const seen = {
    // The step on the screen, and the map over it.
    shown: [] as string[],
    over: new AbortController().signal,
    map: null as { choice: number | null } | null,
    isBack: false,
    hasResults: false,
    refills: 0,
    checks: 0,
    reloads: 0,
  };
  const phone = {
    // The page is not the one that the script is for.
    isBroken: false,
    savedHmo: savedHmo || null,
    isAllowed: () => Promise.resolve(isAllowed),
    lookUp: ({ slug, typed }: Unnamed): Promise<Named | Unnamed> =>
      Promise.resolve(NAMED[slug] ?? { typed, slug, status: "unknown" }),
  };
  let scrollRestoration: ScrollRestoration = "auto";
  const make = () => {
    seen.hasResults = false;
    return stepsIn({
      own,
      history: {
        get scrollRestoration() {
          return scrollRestoration;
        },
        set scrollRestoration(how) {
          scrollRestoration = how;
        },
        get state() {
          return here().state;
        },
        pushState: (state, _, path) => {
          const entry = entryOf(state, path);
          kept.splice(index + 1);
          index = kept.push(entry) - 1;
        },
        replaceState: (state, _, path) => {
          kept[index] = entryOf(state, path);
        },
        go: (by = 0) => {
          // A browser goes later, and tells the page once it is there.
          setTimeout(() => {
            index += by;
            here();
            steps.popped();
          });
        },
      },
      location: {
        get pathname() {
          return here().url.pathname;
        },
        get hash() {
          return here().url.hash;
        },
        get search() {
          return here().url.search;
        },
        reload: () => (seen.reloads += 1),
      },
      savedHmo: () => phone.savedHmo,
      isLocationAllowed: () => phone.isAllowed(),
      lookUp: (spot) => phone.lookUp(spot),
      show: (over, isBack) => {
        if (phone.isBroken) throw new Error("The page has no such part.");
        seen.over = over;
        seen.isBack = isBack;
        seen.map = null;
        const { step, map, choice } = steps.now;
        seen.shown.push(step);
        seen.hasResults = step === "near";
        if (seen.hasResults && map) seen.map = { choice };
      },
      showMap: (isOpen, choice) => {
        if (!seen.hasResults) return false;
        seen.map = isOpen ? { choice } : null;
        return true;
      },
      refill: () => (seen.refills += 1),
      checkSignal: () => (seen.checks += 1),
    });
  };
  let steps: ReturnType<typeof stepsIn>;
  const begin = async (isNewVisit: boolean) => {
    steps = make();
    steps.open(isNewVisit);
    await settled();
  };
  const go = async (by: number) => {
    index += by;
    here();
    steps.popped();
    await settled();
  };
  return {
    seen,
    phone,
    get steps() {
      return steps;
    },
    get address() {
      const { pathname, hash } = here().url;
      return pathname + hash;
    },
    get scrollRestoration() {
      return scrollRestoration;
    },
    get length() {
      return kept.length;
    },
    leave: (state: unknown) => {
      here().state = state;
    },
    begin: () => begin(true),
    refresh: () => begin(false),
    back: (steps = 1) => go(-steps),
    forward: () => go(1),
    // Someone changes the address of this tab by hand.
    type: async (address: string) => {
      kept.splice(index + 1);
      index = kept.push({ state: null, url: at(address) }) - 1;
      steps.popped();
      await settled();
    },
  };
}
async function opened(...args: Parameters<typeof tab>) {
  const one = tab(...args);
  await one.begin();
  return one;
}

describe("asks what is still open, one question at a time", () => {
  test("first the HMO, then the place, and Back from the results leads to the start", async () => {
    const one = await opened("/");
    one.steps.search();
    expect(one.steps.now.step).toBe("hmo");
    one.steps.chooseHmo("maxicare");
    expect(one.steps.now.step).toBe("spot");
    one.steps.chooseSpot(CUBAO);
    expect(one.steps.now.step).toBe("near");
    expect(one.address).toBe("/#hmo=maxicare&near=cubao,quezon-city");
    await one.back();
    expect(one.steps.now).toMatchObject({ step: "start", hmo: "maxicare", spot: CUBAO });
    expect(one.address).toBe("/");
    // Only then may the title take the focus from a sheet that was closed.
    expect(one.seen.isBack).toBe(true);
    one.steps.search();
    expect(one.seen.isBack).toBe(false);
  });

  test("a field on the start only fills that in, and Forward has the new answer", async () => {
    const one = await opened("/", "/", { savedHmo: "maxicare", isAllowed: true });
    expect(one.steps.now).toMatchObject({ step: "start", spot: "here" });
    expect(one.seen).toMatchObject({ refills: 1, checks: 1 });
    one.steps.askHmo();
    one.steps.chooseHmo("etiqa");
    await settled();
    expect(one.steps.now).toMatchObject({ step: "start", hmo: "etiqa" });
    await one.forward();
    expect(one.steps.now).toMatchObject({ step: "hmo", hmo: "etiqa" });
    await one.back();
    expect(one.steps.now).toMatchObject({ step: "start", hmo: "etiqa" });
  });

  test("the nearest ER needs no HMO, and does not replace a place that was typed", async () => {
    const one = await opened("/");
    one.steps.askSpot();
    one.steps.chooseSpot(BAGUIO);
    // There is no HMO yet, so that comes next. They close it.
    expect(one.steps.now.step).toBe("hmo");
    await one.back();
    one.steps.findEr();
    expect(one.steps.now).toMatchObject({ step: "near", er: true, spot: "here" });
    expect(one.address).toBe("/er/#near=here");
    await one.refresh();
    expect(one.steps.now).toMatchObject({ step: "near", er: true });
    await one.back();
    expect(one.steps.now).toMatchObject({ step: "start", er: false, spot: BAGUIO });
  });

  test("without a location they type a place for the ER, and closing that forgets the ER", async () => {
    const one = await opened("/");
    one.steps.findEr();
    one.steps.typeInstead("Location is off.");
    expect(one.steps.now).toMatchObject({ step: "spot", why: "Location is off.", er: true });
    one.steps.back();
    await settled();
    one.steps.search();
    expect(one.steps.now).toMatchObject({ step: "hmo", er: false });
  });

  test("a new choice of a place drops why the last one failed", async () => {
    const one = await opened("/", "/", { savedHmo: "etiqa" });
    one.steps.typeInstead("Location is off.");
    one.steps.chooseSpot(CUBAO);
    expect(one.steps.now).toMatchObject({ step: "near", why: "" });
  });
});

describe("a link", () => {
  test("opens over the start, so that Back leads there", async () => {
    const one = await opened("/#hmo=icare&near=cubao,quezon-city");
    expect(one.seen.shown).toEqual(["start", "near"]);
    expect(one.length).toBe(2);
    await one.back();
    expect(one.steps.now).toMatchObject({ step: "start", hmo: "icare", linked: true });
  });

  test("never makes the browser ask for the location", async () => {
    const one = await opened("/#hmo=icare&near=here");
    expect(one.steps.now).toMatchObject({ step: "start", spot: "here" });
    expect(one.seen.checks).toBe(1);
    const allowed = await opened("/#hmo=icare&near=here", "/", { isAllowed: true });
    expect(allowed.steps.now.step).toBe("near");
  });

  test("does not take over from someone who taps before it goes on", async () => {
    const one = tab("/#hmo=icare&near=here");
    let allow: (isAllowed: boolean) => void = () => undefined;
    one.phone.isAllowed = () => new Promise((done) => (allow = done));
    await one.begin();
    one.steps.askHmo();
    allow(true);
    await settled();
    expect(one.steps.now.step).toBe("hmo");
  });

  test("for an HMO we do not know asks for one, also after a refresh", async () => {
    const one = await opened("/#hmo=zzzz&near=baguio", "/", { savedHmo: "etiqa" });
    const unknown = { step: "start", hmo: null, linked: true };
    expect(one.steps.now).toMatchObject(unknown);
    await one.refresh();
    expect(one.steps.now).toMatchObject(unknown);
    expect(one.seen.checks).toBe(2);
    one.steps.search();
    one.steps.chooseHmo("icare");
    expect(one.steps.now).toMatchObject({ step: "near", hmo: "icare", linked: false });
  });

  test("shows the real name of its place on the start", async () => {
    const one = await opened("/#near=baguio");
    expect(one.steps.now).toMatchObject({ step: "hmo", spot: BAGUIO });
    expect(one.seen.refills).toBe(1);
  });

  test("a late name does not replace what they chose since", async () => {
    const one = tab("/#near=baguio");
    let answer: (named: Named) => void = () => undefined;
    one.phone.lookUp = () => new Promise((done) => (answer = done));
    await one.begin();
    one.steps.askSpot();
    one.steps.chooseSpot(CUBAO);
    answer(BAGUIO);
    await settled();
    expect(one.steps.now.spot).toEqual(CUBAO);
  });

  test("with a place we do not know asks for another, and Back leads to the start", async () => {
    const one = await opened("/#hmo=icare&near=zzzz");
    const unknown: Unnamed = { typed: "Zzzz", slug: "zzzz", status: "unknown" };
    expect(one.steps.takeName(unknown)).toBe(false);
    expect(one.steps.now).toMatchObject({ step: "spot", spot: unknown });
    await one.back();
    expect(one.steps.now.step).toBe("start");
  });

  test("gives way to the person's own HMO, and the rest of it still counts", async () => {
    const one = await opened("/#hmo=icare&near=baguio&map=1", "/", { savedHmo: "etiqa" });
    expect(one.seen.map).toEqual({ choice: null });
    one.steps.useSavedHmo();
    await settled();
    expect(one.address).toBe("/#hmo=etiqa&near=baguio&map=1");
    expect(one.steps.now.linked).toBe(false);
    await one.back();
    expect(one.address).toBe("/#hmo=etiqa&near=baguio");
    await one.back();
    expect(one.steps.now.step).toBe("start");
  });

  test("typed in an open tab is a new visit, and Back goes back", async () => {
    const one = await opened("/#hmo=icare&near=baguio");
    await one.type("/#hmo=etiqa&near=cubao,quezon-city");
    expect(one.steps.now).toMatchObject({ step: "near", hmo: "etiqa" });
    await one.back();
    await one.back();
    expect(one.steps.now).toMatchObject({ step: "near", hmo: "icare" });
  });

  test("asks again when Back skips to the results of another", async () => {
    const one = await opened("/#hmo=icare&near=baguio");
    await one.type("/#hmo=etiqa&near=cubao,quezon-city");
    const { length } = one.seen.shown;
    await one.back(2);
    expect(one.steps.now).toMatchObject({ step: "near", hmo: "icare" });
    expect(one.seen.shown).toHaveLength(length + 1);
  });
});

test("fails to open when the first screen cannot show, so that the page says so", async () => {
  const one = tab("/");
  one.phone.isBroken = true;
  await expect(one.begin()).rejects.toThrow("no such part");
});

test("each search has the time it was asked for, which the map over it keeps", async () => {
  const one = await opened("/#hmo=icare&near=baguio");
  const { chosen } = one.steps.now;
  one.steps.openMap();
  expect(one.steps.now.chosen).toBe(chosen);
  await one.back(2);
  one.steps.search();
  expect(one.steps.now.chosen).toBeGreaterThan(chosen);
});

describe("the map", () => {
  const withMap = async () => {
    const one = await opened("/#hmo=icare&near=baguio");
    one.steps.takeName(BAGUIO);
    one.steps.openMap();
    expect(one.seen.map).toEqual({ choice: null });
    // The page keeps its place in the list itself.
    expect(one.scrollRestoration).toBe("manual");
    return one;
  };

  test("is a step over the results, and closing it asks nothing again", async () => {
    const one = await withMap();
    one.steps.chooseOnMap(652);
    expect(one.address).toBe("/#hmo=icare&near=baguio&map=1&at=652");
    const { over, shown } = one.seen;
    await one.back();
    expect(one.seen.map).toBe(null);
    await one.forward();
    expect(one.seen.map).toEqual({ choice: 652 });
    expect(one.seen.shown).toBe(shown);
    expect(one.seen.shown).toHaveLength(2);
    expect(over.aborted).toBe(false);
    expect(one.steps.now.spot).toEqual(BAGUIO);
  });

  test("that is closed leaves the name that was looked up while it was open", async () => {
    const one = await opened("/#hmo=icare&near=baguio&map=1");
    one.steps.takeName(BAGUIO);
    await one.back();
    expect(one.steps.now).toMatchObject({ step: "near", map: false, spot: BAGUIO });
  });

  test("is there again after a refresh, over results that are asked for again", async () => {
    const one = await withMap();
    one.steps.chooseOnMap(652);
    await one.refresh();
    expect(one.seen.shown.at(-1)).toBe("near");
    expect(one.seen.map).toEqual({ choice: 652 });
  });

  test("goes with the results that something else replaces", async () => {
    const one = await withMap();
    one.steps.typeInstead();
    await settled();
    expect(one.steps.now).toMatchObject({ step: "spot", map: false });
    await one.back();
    expect(one.steps.now.step).toBe("start");
  });

  test("Change leads past it to the step before the results", async () => {
    const one = await withMap();
    one.steps.leaveResults();
    await settled();
    expect(one.steps.now.step).toBe("start");
  });

  test("that a link asks for still opens after an answer is filled in", async () => {
    const one = await opened("/#hmo=icare&near=here&map=1");
    one.steps.askSpot();
    one.steps.chooseSpot(CUBAO);
    await settled();
    expect(one.steps.now).toMatchObject({ step: "start", spot: CUBAO });
    one.steps.search();
    expect(one.seen.map).toEqual({ choice: null });
    expect(one.address).toBe("/#hmo=icare&near=cubao,quezon-city&map=1");
    await one.back();
    expect(one.seen.map).toBe(null);
    expect(one.steps.now.step).toBe("near");
  });
});

test("a late answer is dropped as soon as something else is on the screen", async () => {
  const one = await opened("/#hmo=icare&near=baguio");
  const first = one.seen.over;
  expect(first.aborted).toBe(false);
  await one.back();
  expect(first.aborted).toBe(true);
  one.steps.search();
  const second = one.seen.over;
  one.steps.drop();
  expect(second.aborted).toBe(true);
  one.steps.tryAgain();
  expect(one.seen.over.aborted).toBe(false);
});

test("the last results are a step, and a refresh or Try again asks anew", async () => {
  const one = await opened("/", "/", { savedHmo: "etiqa", isAllowed: true });
  one.steps.showLast();
  expect(one.steps.now.step).toBe("last");
  one.steps.tryAgain();
  expect(one.steps.now.step).toBe("near");
  await one.back();
  one.steps.showLast();
  await one.refresh();
  expect(one.steps.now.step).toBe("start");
});

test.each([{ step: "gone" }, { step: "last" }, "near", 5])(
  "what an older version left in the history starts over: %j",
  async (state) => {
    const one = await opened("/");
    one.leave(state);
    await one.refresh();
    expect(one.steps.now.step).toBe("start");
  },
);

describe("between the pages", () => {
  test("a step that needs the first screen of the other page loads it", async () => {
    const one = await opened("/er/", "/er/", { isAllowed: true, savedHmo: "etiqa" });
    // It needs no HMO, so the address has none.
    expect(one.address).toBe("/er/#near=here");
    await one.back();
    expect(one.seen.reloads).toBe(0);
    // The results of /er/ can show in the page of the start, but its first screen cannot.
    const home = await opened("/");
    home.steps.findEr();
    home.steps.typeInstead();
    await home.back();
    const { over } = home.seen;
    await home.forward();
    expect(home.address).toBe("/er/");
    expect(home.seen.reloads).toBe(1);
    // Until it is there, a late answer changes nothing.
    expect(over.aborted).toBe(true);
  });

  test("an address of the other page, changed by hand, loads that page", async () => {
    const one = await opened("/");
    await one.type("/er/#near=baguio");
    expect(one.seen.reloads).toBe(1);
    expect(one.steps.now.step).toBe("start");
  });

  test("on the page of the ER, a place that is typed goes on by itself", async () => {
    const one = await opened("/er/", "/er/");
    one.steps.askSpot();
    one.steps.chooseSpot(CUBAO);
    expect(one.steps.now.step).toBe("near");
    expect(one.address).toBe("/er/#near=cubao,quezon-city");
  });

  test("the page in Filipino keeps its own path", async () => {
    const own = "/pinakamalapit-na-er/";
    const one = await opened(own, own, { isAllowed: true });
    expect(one.address).toBe(`${own}#near=here`);
    await one.back();
    expect(one.address).toBe(own);
    expect(one.steps.now).toMatchObject({ step: "start", er: true });
  });
});
