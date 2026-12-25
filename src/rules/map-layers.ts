import type { FillLayerSpecification, FilterSpecification, LayerSpecification } from "maplibre-gl";

// Our own colours and few words, so that the pins stand out. For the map that a person can move, and
// for the pictures of it.
export function mapLayers(
  color: (token: string) => string,
  [regular, bold]: [regular: string, bold: string],
): LayerSpecification[] {
  const layer = (name: string) => ({ source: "osm", "source-layer": name });
  const ofClass = (classes: string[]): FilterSpecification => [
    "in",
    ["get", "class"],
    ["literal", classes],
  ];
  const area = (id: string, from: string, fill: string): FillLayerSpecification => ({
    id,
    type: "fill",
    ...layer(from),
    paint: { "fill-color": color(fill) },
  });
  const road = (
    id: string,
    classes: string[],
    line: string,
    width: number,
    minzoom = 0,
  ): LayerSpecification => ({
    id,
    type: "line",
    ...layer("transportation"),
    minzoom,
    filter: ofClass(classes),
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": color(line),
      "line-width": [
        "interpolate",
        ["exponential", 1.5],
        ["zoom"],
        9,
        width / 5,
        13,
        width,
        17,
        width * 6,
      ],
    },
  });
  const label = (
    id: string,
    classes: string[],
    size: number,
    font: string,
    minzoom = 0,
  ): LayerSpecification => ({
    id,
    type: "symbol",
    ...layer("place"),
    minzoom,
    filter: ofClass(classes),
    layout: {
      "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]],
      "text-font": [font],
      "text-size": size,
      "text-max-width": 7,
    },
    paint: {
      "text-color": color("plum"),
      "text-halo-color": color("white"),
      "text-halo-width": 2,
    },
  });
  const main = ["motorway", "trunk", "primary"];
  const middle = ["secondary", "tertiary"];
  return [
    { id: "land", type: "background", paint: { "background-color": color("map-land") } },
    { ...area("green", "landcover", "map-park"), filter: ofClass(["grass", "wood"]) },
    area("parks", "park", "map-park"),
    area("water", "water", "map-water"),
    {
      id: "rivers",
      type: "line",
      ...layer("waterway"),
      paint: { "line-color": color("map-water"), "line-width": 2 },
    },
    road("small", ["minor", "service"], "white", 1.4, 13),
    road("middle-edge", middle, "map-edge", 4),
    road("middle", middle, "white", 2.6),
    road("main-edge", main, "map-edge", 6),
    road("main", main, "map-road", 4.2),
    label("areas", ["suburb", "quarter", "neighbourhood"], 13, regular, 13),
    label("towns", ["city", "town"], 15, bold),
  ];
}
