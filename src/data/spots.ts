import saved from "../../data/spots.json" with { type: "json" };
import type { Tier } from "../rules/spots.ts";

type Row = [name: string, area: string, tier: Tier, lat: number, lon: number, ...others: string[]];

// Those on the map, the most important first. data/README.md says what is in it.
export const savedSpots = () =>
  (saved as unknown as Row[]).map(([name, area, tier, lat, lon, ...others]) => ({
    name,
    area,
    tier,
    lat,
    lon,
    others,
  }));
