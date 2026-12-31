import file from "../../data/websites.json" with { type: "json" };
import { readWebsites } from "../rules/websites.ts";
import { listedPlaces } from "./places.ts";

export const websites = readWebsites(file, listedPlaces);
