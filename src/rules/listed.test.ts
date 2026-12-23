import { expect, test } from "vitest";
import { checkNumbers, PIN_FROM, readPlaceEdits, withEdits, type ListedPlace } from "./listed.ts";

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
