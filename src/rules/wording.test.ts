import { describe, expect, test } from "vitest";
import { hmoOf, NO_HMO } from "./hmos.ts";
import type { Last, Named, Unnamed } from "./last.ts";
import type { FoundNearby, NearbyPlace } from "./nearby.ts";
import {
  sayAsked,
  sayLast,
  sayLink,
  sayPlace,
  sayResults,
  saySaved,
  sayWhyNot,
  type Results,
} from "./wording.ts";

const today = new Date("2026-12-22T13:40:00Z");
const maxicare = hmoOf("maxicare");
const etiqa = hmoOf("etiqa");

const place = (id: number, km: number, checked: string | null = null): NearbyPlace => ({
  ...{ id, name: `Place ${id}`, kind: "hospital", level: 1, town: "Pasig", lat: 14, lon: 121 },
  ...{ phone: { show: `(02) ${id}`, dial: `+632${id}` }, checked, km },
});
const er = place(1, 2);
const listed = [place(2, 3, "2026-12-20"), place(3, 4, "2026-12-20")];
const found = (places: NearbyPlace[], infirmary: NearbyPlace | null = null): FoundNearby => ({
  covered: true,
  places,
  er,
  infirmary,
});

const cubao: Named = {
  name: "Cubao",
  area: "Quezon City, Metro Manila",
  slug: "cubao,quezon-city",
};
const sanJuan: Named = { name: "San Juan", area: "La Union", slug: "san-juan,la-union", shared: 1 };
const others: Named = { name: "TMC", area: "Pasig City, Metro Manila", slug: "611", others: true };

const say = (change: Partial<Results>) =>
  sayResults(
    { answer: found(listed), hmo: maxicare, spot: "here", isSaved: false, ...change },
    today,
  );
// A space that never breaks looks like any other here.
const plain = (text: string | null) => text?.replaceAll("\u00a0", " ");

describe("the title says what is shown and near what", () => {
  const unlisted = found([er, place(4, 5)]);
  const old = "Distances are from where you were then.";
  const call = "These are the nearest. Call and ask before you go.";
  test.each<[string, Partial<Results>, title: string, note: string]>([
    ["a phone", {}, "Near you", ""],
    ["a spot", { spot: cubao }, "Near Cubao", "Quezon City, Metro Manila"],
    ["a saved answer", { isSaved: true }, "Maxicare near where you were", old],
    [
      "a saved answer for a spot",
      { isSaved: true, spot: cubao },
      "Maxicare near Cubao",
      "Quezon City, Metro Manila",
    ],
    [
      "every hospital, saved",
      { isSaved: true, hmo: NO_HMO },
      "All hospitals near where you were",
      old,
    ],
    ["the ER, saved", { isSaved: true, hmo: null }, "Nearest ER near where you were", old],
    ["nothing listed", { answer: unlisted }, "No Maxicare hospital confirmed near you yet", call],
    [
      "nothing listed, saved",
      { answer: unlisted, isSaved: true },
      "No Maxicare hospital confirmed near where you were",
      `${call} ${old}`,
    ],
    [
      "nothing else listed near a hospital",
      { answer: unlisted, spot: others },
      "No other Maxicare hospital confirmed near TMC yet",
      call,
    ],
    [
      "nothing listed near a spot, saved",
      { answer: unlisted, isSaved: true, spot: cubao },
      "No Maxicare hospital confirmed near Cubao",
      call,
    ],
    // Without an HMO there is nothing to confirm.
    ["every hospital", { answer: unlisted, hmo: NO_HMO }, "Near you", ""],
  ])("%s", (_, change, title, note) => {
    expect(say(change)).toMatchObject({ title, note });
  });
});

test("only an HMO can be unlisted or exclude a hospital", () => {
  const unlisted = found([er]);
  expect(say({ answer: unlisted })).toMatchObject({ isUnlisted: true, hasHmo: true });
  expect(say({})).toMatchObject({ isUnlisted: false, hasHmo: true });
  for (const hmo of [NO_HMO, null])
    expect(say({ answer: unlisted, hmo })).toMatchObject({ isUnlisted: false, hasHmo: false });
});

test("when nothing is in reach, it says so and how far the nearest ER is", () => {
  const { places, title, note, isUnlisted } = say({ answer: found([]), spot: others });
  expect({ places, title, isUnlisted }).toEqual({
    places: [],
    title: "Nothing within 50 km",
    isUnlisted: false,
  });
  expect(plain(note)).toMatch(/^We have no other hospital on our list near TMC\. .* 2\.0 km away/);
  expect(plain(say({ answer: found([]), isSaved: true }).note)).toMatch(
    /near where you were\. The nearest ER is about 2 km away/,
  );
});

test("only the distances of a phone's old position are rough", () => {
  const km = (change: Partial<Results>) => plain(say(change).km(er));
  expect(km({})).toBe("2.0 km");
  expect(km({ isSaved: true })).toBe("about 2 km");
  expect(km({ isSaved: true, spot: cubao })).toBe("2.0 km");
});

test("the day of a check shows only when it is clear what was checked", () => {
  const [first] = listed;
  if (!first) throw new Error("There is one.");
  expect(say({}).checked(first)).toBe("20 Dec");
  expect(say({}).checked(er)).toBe(null);
  expect(say({ hmo: null }).checked(first)).toBe(null);
});

describe("the nearest ER", () => {
  const erOf = (change: Partial<Results>) => {
    const { near, ...rest } = say(change).er;
    return { near: plain(near), ...rest };
  };

  test("has its own buttons and number when it is not first in the list", () => {
    expect(erOf({})).toEqual({
      isPinned: true,
      near: "Place 1, 2.0 km.",
      inList: "",
      phone: "(02) 1",
    });
    expect(erOf({ isSaved: true }).near).toBe("Place 1, about 2 km from where you were.");
  });

  test("is pointed out in the list when it is first there", () => {
    expect(erOf({ answer: found([er, ...listed]) })).toEqual({
      isPinned: false,
      near: "Place 1, 2.0 km",
      inList: ", marked ER in the list.",
      phone: "",
    });
  });

  test("is named once when it is all they want", () => {
    expect(say({ hmo: null }).places).toEqual([er]);
    expect(erOf({ hmo: null })).toEqual({ isPinned: false, near: "", inList: "", phone: "" });
  });

  test("comes with a closer infirmary, when there is one", () => {
    expect(say({}).infirmary).toBe(null);
    const answer = found(listed, place(5, 1));
    expect(plain(say({ answer }).infirmary)).toBe("Place 5, 1.0 km");
  });
});

test("the bar above the results names what was asked, with the area of a shared name", () => {
  const typed: Unnamed = { typed: "the hospital in this link", slug: "611" };
  expect(sayAsked(maxicare, "here", false)).toEqual({ what: "Maxicare", near: "near my location" });
  expect(sayAsked(maxicare, "here", true).near).toBe("near where you were");
  expect(sayAsked(NO_HMO, sanJuan, false)).toEqual({
    what: "All hospitals",
    near: "near San Juan, La Union",
  });
  expect(sayAsked(null, cubao, true)).toEqual({ what: "Nearest ER", near: "near Cubao" });
  expect(sayAsked(null, typed, false).near).toBe("near the hospital in this link");
});

describe("the last results", () => {
  const last: Last = {
    at: "2026-12-22T01:05:00Z",
    hmo: "maxicare",
    spot: sanJuan,
    answer: found(listed),
  };

  test("are offered with what they are for, and when they came", () => {
    expect(plain(sayLast(last, maxicare, today))).toBe(
      "Maxicare near San Juan, La Union, 22 Dec, 9:05 am.",
    );
    expect(sayLast({ ...last, spot: "here" }, null, today)).toMatch(
      /^Nearest ER near where you were, /,
    );
  });

  test("say when they were saved", () => {
    const { at } = saySaved(last, { hmo: maxicare, spot: sanJuan }, today);
    expect(plain(at)).toBe("Saved 22 Dec, 9:05 am.");
  });

  const batangas: Named = { ...sanJuan, area: "Batangas", slug: "san-juan,batangas" };
  test.each<[string, Parameters<typeof saySaved>[1], string | null]>([
    ["the same", { hmo: maxicare, spot: sanJuan }, null],
    // The nearest ER is in every answer.
    ["the ER there", { hmo: null, spot: sanJuan }, null],
    ["another HMO", { hmo: etiqa, spot: sanJuan }, "Etiqa near San Juan, La Union"],
    ["every hospital", { hmo: NO_HMO, spot: sanJuan }, "all hospitals near San Juan, La Union"],
    ["another San Juan", { hmo: maxicare, spot: batangas }, "Maxicare near San Juan, Batangas"],
    ["the ER near a phone", { hmo: null, spot: "here" }, "the nearest ER near you"],
    ["typed words", { hmo: maxicare, spot: { typed: "Cubao" } }, "Maxicare near Cubao"],
  ])("say what else was asked for: %s", (_, asked, other) => {
    expect(saySaved(last, asked, today).other).toBe(
      other && `You asked for ${other}. Nothing is saved for that.`,
    );
  });
});

describe("a link", () => {
  const link = { hmo: "maxicare", linked: true, er: false, spot: null };
  const unknown: Unnamed = { typed: "Zzzz", slug: "zzzz", status: "unknown" };
  const shared: Unnamed = { typed: "San Juan", slug: "san-juan", status: "shared" };
  const noPlace = "We do not know the place in this link.";

  test.each<[string, Parameters<typeof sayLink>, text: string, useOwn: string | null]>([
    ["for their own HMO", [link, "maxicare"], "", null],
    ["for an HMO, when they have none saved", [link, null], "", null],
    ["for another HMO", [link, "etiqa"], "This link is for Maxicare", "Use Etiqa"],
    ["for another choice", [link, "none"], "This link is for Maxicare", "Show all hospitals"],
    [
      "for an HMO we do not know",
      [{ ...link, hmo: null }, "etiqa"],
      "We do not know the HMO in this link.",
      "Use Etiqa",
    ],
    [
      "with nothing we know",
      [{ ...link, hmo: null, spot: unknown }, null],
      "We do not know the HMO or the place in this link.",
      null,
    ],
    [
      "for another HMO and a place we do not know",
      [{ ...link, spot: unknown }, "etiqa"],
      `${noPlace} This link is for Maxicare`,
      "Use Etiqa",
    ],
    [
      "with a name that several places share",
      [{ ...link, spot: shared }, null],
      "Several places are called San Juan.",
      null,
    ],
    // The nearest ER needs no HMO.
    ["for the ER", [{ ...link, er: true }, "etiqa"], "", null],
    ["for the ER and an HMO we do not know", [{ ...link, hmo: null, er: true }, null], "", null],
  ])("%s", (_, given, text, useOwn) => {
    expect(sayLink(...given)).toMatchObject({ text, useOwn });
  });

  test("says beside the HMOs what the start could not say first", () => {
    const own = { ...link, linked: false, spot: unknown };
    expect(sayLink(own, null).besideHmos).toBe(noPlace);
    expect(sayLink({ ...own, linked: true }, null).besideHmos).toBe("");
    expect(sayLink({ ...own, spot: shared }, null).besideHmos).toBe("");
  });

  test("never puts its words in the field, and says why another place is needed", () => {
    expect(sayPlace({ typed: "Call 0917", slug: "call-0917" })).toBe("The place in this link");
    expect(sayPlace({ typed: "the hospital you came from", slug: "611", others: true })).toBe(
      "The hospital you came from",
    );
    expect([unknown, shared, null].map(sayPlace)).toEqual([null, null, null]);
    expect(sayWhyNot(shared)).toBe("Which San Juan do you mean?");
    expect(sayWhyNot(unknown)).toBe(`${noPlace} Type a place instead.`);
    expect(sayWhyNot({ ...unknown, slug: "999999" })).toMatch(/^We do not know where that hosp/);
    for (const spot of [null, "here", cubao, { typed: "Cubao", slug: "cubao" }] as const)
      expect(sayWhyNot(spot)).toBe(null);
  });

  test("gives the field a real name, with the area when others share it", () => {
    expect((["here", cubao, sanJuan] as const).map(sayPlace)).toEqual([
      "My location",
      "Cubao",
      "San Juan, La Union",
    ]);
  });
});
