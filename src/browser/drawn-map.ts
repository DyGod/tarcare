import {
  LngLatBounds,
  Map as LibraryMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type LayerSpecification,
  type StyleSpecification,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { formatKm, type Point } from "../rules/distance.ts";
import { kindLabel } from "../rules/nearby.ts";
import { firstView, pinText, type Pin } from "../rules/pins.ts";
import styles from "../styles/map.css?inline";
import { GIVE_UP_MS } from "./page.ts";

/** What to draw, and where. */
interface Wanted {
  box: HTMLElement;
  /** The credit and the card of the chosen place. They can cover the bottom of the box. */
  foot: HTMLElement;
  at: Point;
  /** What it says at that point: "You", or the name of a place. */
  you: string;
  pins: Pin[];
  choose: (pin: Pin, from: HTMLElement) => void;
}

const STEPS = new Map([
  ["ArrowRight", 1],
  ["ArrowDown", 1],
  ["ArrowLeft", -1],
  ["ArrowUp", -1],
]);

/** From one pin to the next one above it at the same position, so that both can be read. */
const FLOOR_REM = 2.375;

const TILES = "https://tiles.openfreemap.org";

/** Our own colours and few words, so that the pins stand out. */
function mapStyle(): StyleSpecification {
  const tokens = getComputedStyle(document.documentElement);
  const color = (name: string) => tokens.getPropertyValue(`--${name}`).trim();
  const layer = (name: string) => ({ source: "osm", "source-layer": name });
  const area = (id: string, from: string, fill: string): LayerSpecification => ({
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
    filter: ["in", ["get", "class"], ["literal", classes]],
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
    filter: ["in", ["get", "class"], ["literal", classes]],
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
  return {
    version: 8,
    glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
    sources: { osm: { type: "vector", url: `${TILES}/planet` } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": color("map-land") } },
      {
        ...area("green", "landcover", "map-park"),
        filter: ["in", ["get", "class"], ["literal", ["grass", "wood"]]],
      } as LayerSpecification,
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
      label("areas", ["suburb", "quarter", "neighbourhood"], 13, "Noto Sans Regular", 13),
      label("towns", ["city", "town"], 15, "Noto Sans Bold"),
    ],
  };
}

// Here and not in prepare(), which can run twice at once when the map is closed and opened again.
const sheet = new CSSStyleSheet();
sheet.replaceSync(styles);
document.adoptedStyleSheets.push(sheet);
setWorkerUrl(workerUrl);

/** Everything that is ours to send, so that only the map's own server is left to wait for. */
export async function prepare() {
  // The library asks for it again, and then it is already here.
  const response = await fetch(workerUrl);
  if (!response.ok) throw new Error("The map has no worker");
  await response.arrayBuffer();
}

function pinFor(pin: Pin, choose: Wanted["choose"]) {
  const { place, isEr } = pin;
  const button = document.createElement("button");
  button.type = "button";
  button.className = isEr ? "pin er" : "pin";
  button.textContent = pinText(pin);
  button.ariaLabel = `${pinText(pin)}. ${place.name}, ${formatKm(place.km)}, ${kindLabel(place)}`;
  // The nearest ends up on top.
  button.style.setProperty("--above", String(isEr ? 99 : 50 - (pin.number ?? 0)));
  button.addEventListener("click", () => {
    choose(pin, button);
  });
  return button;
}

/**
 * The map itself. Only map.ts imports this file, and only after a tap, because the library in it is
 * many times larger than the rest of the site. It fails when nothing but the pins could be shown.
 * Aborting removes the map. The answer is a function that marks a pin and brings it into view.
 */
export async function drawMap(
  { box, foot, at, you, pins, choose }: Wanted,
  signal: AbortSignal,
): Promise<(chosen: Pin | null) => void> {
  signal.throwIfAborted();
  const map = new LibraryMap({
    container: box,
    style: mapStyle(),
    center: at,
    zoom: 12,
    maxZoom: 18,
    // The page has the credit itself.
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  signal.addEventListener("abort", () => {
    map.remove();
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");
  const zoom = box.querySelector<HTMLElement>(".maplibregl-ctrl-group");

  const covered = () =>
    Math.max(0, box.getBoundingClientRect().bottom - foot.getBoundingClientRect().top);
  /** The sizes in map.css follow the size of the text, so what is kept free does too. */
  const rem = (count: number) =>
    count * parseFloat(getComputedStyle(document.documentElement).fontSize);
  /** From the right edge to a pin that must not be under the buttons of the map. */
  const beside = () => (zoom?.offsetWidth ?? 0) + rem(3.25);
  const rise = ({ floor }: Pin) => rem(FLOOR_REM * floor);
  /** The library jumps instead of sliding for someone who asked for less movement. */
  const frame = (points: Point[], up: number, duration: number) => {
    // A pin stands above its place and to the right, and "You" under it. The buttons are at the right.
    const padding = {
      top: rem(3.5) + up,
      right: beside() + rem(0.5),
      bottom: covered() + rem(2.25),
      left: rem(2),
    };
    const { clientWidth, clientHeight } = box;
    const bounds = points.reduce((all, one) => all.extend(one), new LngLatBounds());
    if (
      clientWidth - padding.left - padding.right >= rem(1) &&
      clientHeight - padding.top - padding.bottom >= rem(3)
    ) {
      map.fitBounds(bounds, { padding, maxZoom: 15, duration });
      return;
    }
    // No room for all of them, so the last one goes in the middle of what is free.
    const center = points.at(-1) ?? at;
    map.easeTo({ center, offset: [-rem(1.5), (rem(2.75) + up - covered()) / 2], duration });
  };
  const bringIntoView = (pin: Pin) => {
    const { x, y } = map.project(pin.place);
    const top = y - rise(pin) - rem(2.75);
    if (
      x < rem(0.5) ||
      top < rem(0.25) ||
      x > box.clientWidth - beside() ||
      y > box.clientHeight - covered() - rem(0.5)
    )
      frame([at, pin.place], rise(pin), 500);
  };

  const buttons = pins.map((pin) => {
    const button = pinFor(pin, choose);
    new Marker({ element: button, anchor: "bottom-left", offset: [0, -rise(pin)] })
      .setLngLat(pin.place)
      .addTo(map);
    // The keyboard can reach a pin that is outside the part in view.
    button.addEventListener("focus", () => {
      bringIntoView(pin);
    });
    return button;
  });
  /** Tab stops at one pin, first the ER, and the arrows go to the others. Twenty stops are too many. */
  const stopAt = (stop: number) => {
    buttons.forEach((button, i) => {
      button.tabIndex = i === stop ? 0 : -1;
    });
  };
  stopAt(pins.findIndex(({ isEr }) => isEr));
  buttons.forEach((button, i) => {
    button.addEventListener("keydown", (event) => {
      const step = STEPS.get(event.key);
      if (!step) return;
      event.preventDefault();
      // Or the map moves too.
      event.stopPropagation();
      const next = (i + step + buttons.length) % buttons.length;
      stopAt(next);
      buttons[next]?.focus();
    });
  });
  const mark = document.createElement("div");
  mark.className = "you";
  const name = document.createElement("span");
  name.textContent = you;
  mark.append(name);
  new Marker({ element: mark }).setLngLat(at).addTo(map);
  frame(firstView(at, pins), Math.max(...pins.map(rise)), 0);

  // One missing or slow tile only leaves a gap. The check below tells if there is anything at all.
  // The library only tells that it is done in a new frame, and a failure alone does not ask for one.
  map.on("error", () => {
    map.triggerRepaint();
  });
  await Promise.race([map.once("load"), new Promise((done) => setTimeout(done, GIVE_UP_MS))]);
  if (!map.queryRenderedFeatures().length) throw new Error("The map is empty");

  let shown: Pin | null = null;
  // As when the phone is turned.
  map.on("resize", () => {
    if (shown) bringIntoView(shown);
  });
  return (chosen) => {
    shown = chosen;
    pins.forEach((pin, i) => {
      buttons[i]?.setAttribute("aria-current", String(pin === chosen));
    });
    if (!chosen) return;
    stopAt(pins.indexOf(chosen));
    bringIntoView(chosen);
  };
}
