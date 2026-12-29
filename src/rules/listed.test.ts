import { expect, test } from "vitest";
import {
  checkNumbers,
  PIN_FROM,
  readOtherPlaces,
  readPlaceEdits,
  withEdits,
  withOthers,
  type ListedPlace,
} from "./listed.ts";

const listed: ListedPlace = {
  number: 62,
  name: "ACE MEDICAL CENTER",
  kind: "hospital",
  level: 2,
  phone: "0917 000 0000",
  street: "DE VENECIA ROAD",
  town: "DAGUPAN CITY",
  province: "DAGUPAN CITY",
  region: "REGION I",
  lat: 16.05,
  lon: 120.3,
  osm: "w1",
  osmName: "Another Hospital",
  position: "sure",
};
const pin = {
  position: "check",
  lat: 16.018158,
  lon: 120.331899,
  osm: "w980647982",
  osmName: "ACE Medical Center",
  from: "map",
};
const edit = { number: 62, listed: listed.name };
const lay = (...edits: object[]) => withEdits([listed], readPlaceEdits(edits));

test("changes only what the edit names", () => {
  expect(lay()).toEqual([listed]);
  expect(lay({ ...edit, phone: null })).toEqual([{ ...listed, phone: null }]);
  const { position, lat, lon, osm, osmName } = pin;
  expect(lay({ ...edit, pin })).toEqual([{ ...listed, position, lat, lon, osm, osmName }]);
});

test("a pin can come from each source we offer", () => {
  for (const from of Object.keys(PIN_FROM))
    expect(lay({ ...edit, pin: { ...pin, from } })[0]?.lat).toBe(pin.lat);
});

test("a wrong pin goes away with everything that came with it", () => {
  expect(lay({ ...edit, pin: { position: "missing" } })).toEqual([
    { ...listed, lat: null, lon: null, osm: null, osmName: null, position: "missing" },
  ]);
});

test("a place without a level is an infirmary", () => {
  expect(lay({ ...edit, level: null })[0]).toMatchObject({ kind: "infirmary", level: null });
  expect(lay({ ...edit, level: 3 })[0]).toMatchObject({ kind: "hospital", level: 3 });
});

test("stops when the number now belongs to another place", () => {
  expect(() => lay({ ...edit, listed: "OLD NAME" })).toThrow("62");
  expect(() => lay({ ...edit, number: 63 })).toThrow("63");
  // Other lists that keep a number are checked in the same way.
  expect(() => {
    checkNumbers([listed], [{ ...edit, listed: "OLD NAME" }], "calls.json");
  }).toThrow(/^calls.json has 62 as "OLD NAME"/);
});

test.each([
  { number: "62" },
  { listed: "" },
  { name: " " },
  { name: "Two\nlines" },
  { name: "x".repeat(201) },
  { level: 4 },
  { level: "2" },
  { phone: 917 },
  // The file is public, so nothing else may slip into it.
  { note: "Told by Ana" },
  { pin: { ...pin, from: "Ana" } },
  { pin: { ...pin, why: "Told by Ana" } },
  { pin: { ...pin, position: "no town" } },
  { pin: { position: "missing", from: "map" } },
  { pin: { ...pin, osm: "https://example.com" } },
  { pin: { ...pin, lat: "16" } },
  // The latitude and longitude the wrong way round.
  { pin: { ...pin, lat: pin.lon, lon: pin.lat } },
  { pin: null },
])("refuses an edit with %j", (wrong) => {
  expect(() => readPlaceEdits([{ ...edit, ...wrong }])).toThrow("edit 1");
});

test("refuses two edits of one place", () => {
  expect(() => readPlaceEdits([edit, edit])).toThrow("edit 2");
  expect(() => readPlaceEdits({ edits: [] })).toThrow();
});

const other = {
  ...{ number: 90, name: "ANA'S INFIRMARY", level: null, owner: "private", phone: null },
  ...{ street: null, town: "DAGUPAN CITY", province: "DAGUPAN CITY", region: "REGION I", pin },
  ...{ checked: "2026-12-29", sources: ["https://example.com/open"] },
};

test("a place that PhilHealth does not list is an infirmary that says so, after the others", () => {
  const { position, lat, lon, osm, osmName } = pin;
  const [first, added] = withOthers([listed], readOtherPlaces([other]));
  expect(first).toBe(listed);
  expect(added).toMatchObject({ number: 90, kind: "infirmary", level: null, isOther: true });
  expect(added).toMatchObject({ position, lat, lon, osm, osmName });
  expect(added).not.toHaveProperty("sources");
});

test.each([
  // It could then be the nearest ER.
  { level: 1 },
  { kind: "hospital" },
  { sources: [] },
  { sources: ["Told by Ana"] },
  { sources: ["https://"] },
  { checked: "soon" },
  { pin: null },
  { owner: null },
])("refuses another place with %j", (wrong) => {
  expect(() => readOtherPlaces([{ ...other, ...wrong }])).toThrow("at place 1");
});

test("an edit corrects another place, but cannot make it a hospital", () => {
  const others = readOtherPlaces([other]);
  const change = { number: 90, listed: other.name };
  const lay = (edit: object) => withEdits(others, readPlaceEdits([{ ...change, ...edit }]));
  expect(lay({ phone: "0917 000 0000", level: null })).toEqual([
    { ...others[0], phone: "0917 000 0000" },
  ]);
  expect(() => lay({ level: 1 })).toThrow("gives 90 a level");
});

test("stops when PhilHealth lists the other place now, or its number was used before", () => {
  const others = readOtherPlaces([other]);
  expect(() => withOthers([{ ...listed, number: 90 }], others)).toThrow("the number 90");
  expect(() => withOthers([], [...others, ...others])).toThrow("the number 90");
});
