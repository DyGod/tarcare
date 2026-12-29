import others from "../../data/other-places.json" with { type: "json" };
import edits from "../../data/place-edits.json" with { type: "json" };
import listed from "../../data/places.json" with { type: "json" };
import {
  readOtherPlaces,
  readPlaceEdits,
  withEdits,
  withOthers,
  type ListedPlace,
} from "../rules/listed.ts";

// As they are listed, without what people changed.
export const listedPlaces = withOthers(listed as ListedPlace[], readOtherPlaces(others));

export const everyPlace = (): ListedPlace[] => withEdits(listedPlaces, readPlaceEdits(edits));
