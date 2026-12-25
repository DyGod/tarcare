import { expect, test } from "vitest";
import type { NearbyPlace } from "./nearby.ts";
import { firstPins, pinsFor, pinText, withEr } from "./pins.ts";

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

test("places at the same position stand on top of each other, and the rest on the ground", () => {
  const at = (id: number, metres: number): NearbyPlace => ({
    ...place(id, 1),
    lat: 14 + metres / 111_000,
  });
  const pins = pinsFor([at(1, 0), at(2, 0), at(3, 500), at(4, 30)], {
    er: at(5, 500),
    infirmary: null,
  });
  expect(pins.map(({ floor }) => floor)).toEqual([0, 1, 0, 2, 1]);
});

test("first shows the few nearest, and the ER however far it is", () => {
  const places = [1, 1.5, 2, 2.4, 2.45, 9].map((km, i) => place(i + 1, km));
  const seen = (list: NearbyPlace[], er: NearbyPlace) =>
    firstPins(pinsFor(list, { er, infirmary: null })).map((some) =>
      some.map(({ place }) => place.id),
    );
  expect(seen(places, place(50, 60))).toEqual([
    [1, 2, 3, 4, 50],
    [1, 2, 3, 50],
    [1, 2, 50],
    [1, 50],
    [50],
  ]);
  expect(seen([place(1, 10), place(2, 30)], place(1, 10))).toEqual([[1], [1], [1], [1], [1]]);
});

test("a chosen one shows with the nearest ER, unless that is farther away", () => {
  const seen = (km: number, er: NearbyPlace) => {
    const pins = pinsFor([place(1, km)], { er, infirmary: null });
    const [first] = pins;
    if (!first) throw new Error("There is one");
    return withEr(first, pins).map((some) => some.map(({ place }) => place.id));
  };
  expect(seen(3, place(9, 1))).toEqual([[1, 9], [1]]);
  expect(seen(1, place(9, 40))).toEqual([[1]]);
  expect(seen(1, place(1, 1))).toEqual([[1]]);
});
