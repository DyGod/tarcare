import type { Place, Source } from "./nearby.ts";

/** Answers like the database does, for tests. */
export const inMemory = (places: Place[]): Source => ({
  inBox: ({ south, north, west, east }) =>
    Promise.resolve(
      places.filter(({ lat, lon }) => lat >= south && lat <= north && lon >= west && lon <= east),
    ),
  everyHospital: () => Promise.resolve(places.filter(({ kind }) => kind === "hospital")),
});
