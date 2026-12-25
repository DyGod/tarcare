import { readFileSync } from "node:fs";
import type { Tier } from "../rules/spots.ts";

type Row = [name: string, area: string, tier: Tier, lat: number, lon: number, ...others: string[]];

// Those on the map, the most important first. data/README.md says what is in it.
export const savedSpots = () =>
  (JSON.parse(readFileSync("data/spots.json", "utf8")) as Row[]).map(
    ([name, area, tier, lat, lon, ...others]) => ({ name, area, tier, lat, lon, others }),
  );
