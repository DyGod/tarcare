import edits from "../../data/place-edits.json" with { type: "json" };
import listed from "../../data/places.json" with { type: "json" };
import { readPlaceEdits, withEdits, type ListedPlace } from "../rules/listed.ts";

export const everyPlace = (): ListedPlace[] =>
  withEdits(listed as ListedPlace[], readPlaceEdits(edits));
