import { expect, test } from "vitest";
import {
  FROM_CARD,
  hashOf,
  isSlug,
  numberIn,
  readAddress,
  sayingOf,
  type Link,
} from "./address.ts";

const nothing: Link = {
  hmo: null,
  near: null,
  others: false,
  map: false,
  at: null,
};

test.each<[string, Partial<Link>]>([
  ["#hmo=icare&near=here", { hmo: "icare", near: "here" }],
  ["#hmo=none&near=pasig", { hmo: "none", near: "pasig" }],
  ["#hmo=icare&near=pasig", { hmo: "icare", near: "pasig" }],
  ["#hmo=icare&near=cubao,quezon-city", { hmo: "icare", near: "cubao,quezon-city" }],
  ["#hmo=icare&near=652", { hmo: "icare", near: "652" }],
  ["#hmo=icare&near=652&others=1", { hmo: "icare", near: "652", others: true }],
  ["#hmo=icare&near=pasig&map=1", { hmo: "icare", near: "pasig", map: true }],
  ["#hmo=icare&near=pasig&map=1&at=652", { hmo: "icare", near: "pasig", map: true, at: 652 }],
  ["#near=here&map=1", { near: "here", map: true }],
  ["#at=652", { at: 652 }],
  ["", {}],
])("writes and reads %s", (hash, link) => {
  expect(hashOf(link)).toBe(hash);
  expect(readAddress(hash)).toEqual({ ...nothing, ...link });
});

test("reads what people type by hand, also after a question mark", () => {
  const near = (typed: string) => readAddress(`#near=${typed}`).near;
  expect(readAddress("?hmo=icare&near=pasig")).toEqual(readAddress("#hmo=icare&near=pasig"));
  expect(readAddress("#hmo=iCare").hmo).toBe("icare");
  expect(near("Parañaque")).toBe("paranaque");
  expect(near("Para%C3%B1aque")).toBe("paranaque");
  expect(near("Cubao, Quezon City")).toBe("cubao,quezon-city");
  expect(near("Cubao%2C+Quezon+City")).toBe("cubao,quezon-city");
  expect(near("HERE")).toBe("here");
  expect(near(" 652 ")).toBe("652");
});

test("an HMO or a place that cannot be one of ours is not left out unseen", () => {
  for (const hmo of ["philhealth", "__proto__", "<b>", "maxicare,icare"])
    expect(readAddress(`#hmo=${hmo}&near=pasig`), hmo).toMatchObject({ hmo: "", near: "pasig" });
  for (const near of [
    "🏥",
    "--",
    "-652",
    "0652",
    "0",
    "6.52",
    ",652",
    "9".repeat(10),
    "a".repeat(201),
    "closed-today-call-0917-555-0134-now",
    "14.5995N,120.9842E",
  ])
    expect(readAddress(`#near=${near}`).near, near).toBe("");
});

test("nothing else gets through", () => {
  for (const at of ["", "0", "../terms", "1e9", "-1"])
    expect(readAddress(`#at=${at}`), at).toEqual(nothing);
  for (const hash of ["#", FROM_CARD, "#hmo", "#hmo=&near=", "#%", "#lat=14.5605&lon=121.0765"])
    expect(readAddress(hash), hash).toEqual(nothing);
  expect(readAddress("#near=pasig&map=yes&others=true&at=652x")).toEqual({
    ...nothing,
    near: "pasig",
  });
});

test("a position typed by hand never becomes a place", () => {
  for (const near of ["14.5605,121.0765", "14-5605,121-0765", "14.5605 121.0765"]) {
    expect(readAddress(`#near=${near}`).near).toBe("");
    expect(isSlug(near)).toBe(false);
  }
});

test("tells a slug from other text, and a hospital from other spots", () => {
  for (const slug of ["pasig", "cubao,quezon-city", "386,manila", "652"])
    expect(isSlug(slug)).toBe(true);
  for (const other of ["", "here", "Pasig", "parañaque", "a,,b", "a b", 'x" OR "y', "0652"])
    expect(isSlug(other), other).toBe(false);
  expect(numberIn("652")).toBe(652);
  for (const other of ["386,manila", "pasig", "", "1e9", "0"]) expect(numberIn(other)).toBeNull();
});

test("until its name is known, a spot is called what its slug says", () => {
  expect(sayingOf("cubao,quezon-city")).toBe("Cubao, Quezon City");
  expect(sayingOf("san-fernando")).toBe("San Fernando");
});
