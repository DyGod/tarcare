import edits from "../../data/place-edits.json" with { type: "json" };
import listed from "../../data/places.json" with { type: "json" };
import { readPlaceEdits, withEdits, type ListedPlace } from "../rules/listed.ts";

/** Every place we know, as people corrected it. */
export const everyPlace = (): ListedPlace[] =>
  withEdits(listed as ListedPlace[], readPlaceEdits(edits));
