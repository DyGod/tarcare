import listed from "../../data/places.json" with { type: "json" };
import file from "../../data/websites.json" with { type: "json" };
import { readWebsites } from "../rules/websites.ts";

export const websites = readWebsites(file, listed);
