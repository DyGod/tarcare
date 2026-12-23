import { expect, test } from "vitest";
import type { NearbyPlace } from "./nearby.ts";
import { firstView, pinsFor, pinText } from "./pins.ts";

const place = (id: number, km: number, level: number | null = 2): NearbyPlace => ({
  id,
  name: `Place ${id}`,
  kind: level === null ? "infirmary" : "hospital",
  level,
  town: "Pasig",
  lat: 14 + km / 100,
  lon: 121,
  phone: null,
  checked: null,
  km,
});
const at = { lat: 14, lon: 121 };
const texts = (...args: Parameters<typeof pinsFor>) =>
  pinsFor(...args).map((pin) => [pin.place.id, pinText(pin)]);

test("each pin has the number of its place in the list", () => {
  const places = [place(7, 1), place(3, 2), place(5, 3)];
  expect(texts(places, { er: place(3, 2), infirmary: null })).toEqual([
    [7, "1"],
    [3, "2 ER"],
    [5, "3"],
  ]);
});

test("the nearest ER and a closer infirmary have a pin when they are not in the list", () => {
  expect(texts([place(7, 40)], { er: place(3, 30), infirmary: place(9, 2, null) })).toEqual([
    [7, "1"],
    [3, "ER"],
    [9, "Infirmary"],
  ]);
});

test("an infirmary says so on its pin, and never has two", () => {
  const infirmary = place(9, 2, null);
  expect(texts([infirmary], { er: place(3, 30), infirmary })).toEqual([
    [9, "1 Infirmary"],
    [3, "ER"],
  ]);
});

test("first shows the person, the few nearest, and the ER however far it is", () => {
  const places = [1, 1.5, 2, 2.4, 2.45, 9].map((km, i) => place(i + 1, km));
  const seen = (list: NearbyPlace[], er: NearbyPlace) =>
    firstView(at, pinsFor(list, { er, infirmary: null })).map((point) =>
      "id" in point ? point.id : "you",
    );
  expect(seen(places, place(50, 60))).toEqual(["you", 1, 2, 3, 4, 50]);
  expect(seen([place(1, 10), place(2, 30)], place(1, 10))).toEqual(["you", 1]);
});
