import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { isCovered } from "./area.ts";

test.each([
  ["Pasig", 14.5605, 121.0765],
  ["Basco, Batanes", 20.449, 121.97],
  ["Puerto Princesa", 9.74, 118.735],
  ["Matnog, Sorsogon", 12.585, 124.085],
  ["Virac, Catanduanes", 13.584, 124.237],
  ["Santander, Cebu", 9.42, 123.335],
  ["Toledo, Cebu", 10.377, 123.64],
  ["Bantayan, Cebu", 11.168, 123.722],
  ["Davao City", 7.064, 125.608],
  ["Digos", 6.75, 125.357],
  ["Culasi, Matnog", 12.541, 124.075],
  ["Pio V. Corpus, Masbate", 11.884, 124.049],
  ["San Jose, Romblon", 12.062, 121.959],
  ["Bulalacao, Mindoro", 12.259, 121.384],
  ["Pilar, Cebu", 10.807, 124.565],
  ["Mangsee, Balabac", 7.511, 117.314],
  ["Sapatos, Masbate", 11.756, 123.023],
  ["Carnaza, Cebu", 11.509, 124.098],
  ["Caubian, Cebu", 10.277, 124.169],
  ["Balangonan, Davao Occidental", 5.571, 125.354],
  ["Tacul, Davao del Sur", 6.808, 125.087],
  ["Buda, Davao City", 7.52, 125.237],
  ["Il Papa, Davao de Oro", 7.996, 125.834],
  ["Iloilo City", 10.72, 122.562],
  ["Dumaguete", 9.307, 123.308],
  ["San Carlos, Negros", 10.483, 123.418],
  ["Caluya, Antique", 11.931, 121.548],
  ["Semirara, Antique", 12.065, 121.391],
  ["Boracay", 11.967, 121.925],
  ["Kidapawan", 7.008, 125.089],
  ["New Israel, Cotabato", 6.923, 125.191],
  ["Talus, Sarangani", 6.434, 125.306],
  ["Kalagangan, Bukidnon", 7.691, 125.39],
  ["General Santos", 6.113, 125.172],
  ["Cagayan de Oro", 8.482, 124.647],
  ["Zamboanga City", 6.913, 122.073],
  ["Cotabato City", 7.216, 124.248],
  ["Marawi", 7.998, 124.293],
  ["Mambajao, Camiguin", 9.25, 124.716],
  ["Pikit, in the Special Geographic Area", 7.05, 124.67],
  ["Tagbilaran", 9.65, 123.855],
  ["Tubigon, Bohol", 9.952, 123.963],
  ["Siquijor", 9.214, 123.515],
  ["Ormoc", 11.006, 124.607],
  ["Allen, Samar", 12.501, 124.283],
  ["Palompon, Leyte", 11.048, 124.383],
  ["Isabel, Leyte", 10.926, 124.434],
  ["Capul, Northern Samar", 12.423, 124.182],
  ["San Vicente, Northern Samar", 12.273, 124.1],
  ["Tagapul-an, Samar", 12.048, 124.159],
  ["San Roque, Surigao del Sur", 7.916, 126.366],
  ["Cabul-an, Bohol", 10.156, 124.045],
  ["Bislig", 8.21, 126.32],
  ["Butuan", 8.949, 125.543],
  ["Isabela, Basilan", 6.704, 121.971],
  ["Jolo, Sulu", 6.053, 121.002],
  ["Bongao, Tawi-Tawi", 5.029, 119.773],
  ["Taganak, Turtle Islands", 6.083, 118.305],
  ["Siargao", 9.79, 126.155],
  ["Guiuan, Samar", 11.032, 125.725],
  ["a boat between Cebu and Leyte", 10.6, 124.3],
])("covers %s", (_, lat, lon) => {
  expect(isCovered({ lat, lon })).toBe(true);
});

test.each([
  ["Sandakan, Malaysia", 5.84, 118.117],
  ["Semporna, Malaysia", 4.48, 118.611],
  ["Miangas, Indonesia", 5.557, 126.585],
  ["Manado, Indonesia", 1.475, 124.842],
  ["Kaohsiung, Taiwan", 22.627, 120.301],
  ["Hong Kong", 22.3, 114.17],
])("does not cover %s", (_, lat, lon) => {
  expect(isCovered({ lat, lon })).toBe(false);
});

test("covers every place on our list", () => {
  const file = new URL("../../data/places.json", import.meta.url);
  const places = JSON.parse(readFileSync(file, "utf8")) as {
    name: string;
    lat: number | null;
    lon: number | null;
  }[];
  const left = places.filter(
    ({ lat, lon }) => lat !== null && lon !== null && !isCovered({ lat, lon }),
  );
  expect(left.map(({ name, lat, lon }) => `${name} ${String(lat)} ${String(lon)}`)).toEqual([]);
});
