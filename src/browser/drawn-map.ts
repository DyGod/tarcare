import {
  GeoJSONSource,
  Map as LibraryMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { formatKm, type Point } from "../rules/distance.ts";
import { kindLabel } from "../rules/nearby.ts";
import { FARTHEST, moved, type Box } from "../rules/frame.ts";
import { looksAt, type Look, type Measured } from "../rules/look.ts";
import { mapLayers } from "../rules/map-layers.ts";
import { pinText, type Pin } from "../rules/pins.ts";
import styles from "../styles/map.css?inline";
import { GIVE_UP_MS } from "./waits.ts";

interface Wanted {
  box: HTMLElement;
  // The part of the box that nothing covers but the buttons of the map, which are in it.
  free: HTMLElement;
  tools: HTMLElement;
  at: Point;
  // What it says at that point: "You", or the name of a place.
  you: string;
  pins: Pin[];
  chosen: () => Pin | null;
  choose: (pin: Pin, from: HTMLElement) => void;
}

export interface Drawn {
  // Marks the pin that is chosen now and slides to it. When none is, the map goes back to how it looked
  // at first, but not for someone who moved it.
  choose: () => void;
  // Shows the person with the chosen place, or as at first, also to someone who moved the map.
  look: (how: "slide" | "jump") => void;
}

const STEPS = new Map([
  ["ArrowRight", 1],
  ["ArrowDown", 1],
  ["ArrowLeft", -1],
  ["ArrowUp", -1],
]);

const TILES = "https://tiles.openfreemap.org";

// Here and not in prepare(), which can run twice at once when the map is closed and opened again.
const sheet = new CSSStyleSheet();
sheet.replaceSync(styles);
document.adoptedStyleSheets.push(sheet);
setWorkerUrl(workerUrl);

// Everything that is ours to send, so that only the map's own server is left to wait for.
export async function prepare() {
  // The library asks for it again, and then it is already here.
  const response = await fetch(workerUrl);
  if (!response.ok) throw new Error("The map has no worker");
  await response.arrayBuffer();
}

// Straight, as the distances are. Only a service that gets their position could tell the road.
const lineTo = (at: Point, place: Point | null) => ({
  type: "Feature" as const,
  properties: {},
  geometry: {
    type: "LineString" as const,
    coordinates: place ? [at, place].map(({ lon, lat }) => [lon, lat]) : [],
  },
});

const toBox = (one: Element): Box => {
  const { left, top, right, bottom } = one.getBoundingClientRect();
  return { left, top, right, bottom };
};

function pinFor(pin: Pin, choose: Wanted["choose"]) {
  const { place, isEr } = pin;
  const button = document.createElement("button");
  button.type = "button";
  button.className = isEr ? "pin er" : "pin";
  if (isEr) {
    for (const part of [pin.number, "ER"]) {
      if (part === null) continue;
      const element = document.createElement(part === "ER" ? "b" : "span");
      element.textContent = String(part);
      if (button.firstChild) button.append(" ");
      button.append(element);
    }
  } else button.textContent = pinText(pin);
  button.ariaLabel = `${pinText(pin)}. ${place.name}, ${formatKm(place.km)}, ${kindLabel(place)}`;
  // The nearest ends up on top.
  button.style.setProperty("--above", String(isEr ? 99 : 50 - (pin.number ?? 0)));
  button.addEventListener("click", () => {
    choose(pin, button);
  });
  return button;
}

// The map itself. Only map.ts imports this file, and only after a tap, because the library in it is
// many times larger than the rest of the site. It fails when nothing but the pins could be shown.
// Aborting removes the map.
export async function drawMap(
  { box, free, tools, at, you, pins, chosen, choose }: Wanted,
  signal: AbortSignal,
): Promise<Drawn> {
  signal.throwIfAborted();
  const tokens = getComputedStyle(document.documentElement);
  const color = (name: string) => tokens.getPropertyValue(`--${name}`).trim();
  const line = (id: string, token: string, width: number, dashes?: number[]) => ({
    id,
    type: "line" as const,
    source: "way",
    layout: { "line-cap": "round" as const },
    paint: {
      "line-color": color(token),
      "line-width": width,
      ...(dashes && { "line-dasharray": dashes }),
    },
  });
  const map = new LibraryMap({
    container: box,
    style: {
      version: 8,
      glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
      sources: {
        osm: { type: "vector", url: `${TILES}/planet` },
        way: { type: "geojson", data: lineTo(at, null) },
      },
      layers: [
        ...mapLayers(color, ["Noto Sans Regular", "Noto Sans Bold"]),
        line("way-edge", "white", 7),
        line("way", "plum", 3, [1, 2]),
      ],
    },
    center: at,
    zoom: 12,
    minZoom: FARTHEST,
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
  map.addControl(new NavigationControl({ showCompass: false }));
  // With our own buttons. The library still takes it away with the map.
  tools.append(...box.querySelectorAll(".maplibregl-ctrl-group"));

  const { standOf, lookAt, wordAt, isClear } = looksAt(at, pins);
  // The sizes in map.css follow the size of the text, so what is kept free does too.
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

  const buttons = pins.map((pin) => {
    const button = pinFor(pin, choose);
    const { corner, rise } = standOf(pin);
    new Marker({ element: button, anchor: corner, offset: [0, rem() * rise] })
      .setLngLat(pin.place)
      .addTo(map);
    // The keyboard can reach a pin that is outside the part in view.
    button.addEventListener("focus", () => {
      if (button.matches(":focus-visible") && !isClear(pin, map.project(pin.place), measure()))
        look("slide", pin);
    });
    return button;
  });
  // Tab stops at one pin, first the ER, and the arrows go to the others. Twenty stops are too many.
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

  const dot = document.createElement("div");
  dot.className = "you";
  new Marker({ element: dot }).setLngLat(at).addTo(map);
  const word = document.createElement("div");
  word.className = "you-name";
  word.textContent = you;
  const wordMarker = new Marker({ element: word, anchor: "top-left" }).setLngLat(at).addTo(map);

  const sizeOf = ({ offsetWidth: width, offsetHeight: height }: HTMLElement) => ({ width, height });
  const measure = (): Measured => {
    const whole = box.getBoundingClientRect();
    const within = (one: Element) => moved(toBox(one), -whole.left, -whole.top);
    const shown = [...tools.children].filter((one) => one.getClientRects().length);
    return {
      room: within(free),
      taken: shown.map(within),
      rem: rem(),
      word: sizeOf(word),
      pins: buttons.map(sizeOf),
    };
  };

  // Null once the person looks at a part they went to themselves.
  let ours: Look | null = null;
  const placeWord = () => {
    const { left, top } = ours?.word ?? wordAt(map.getZoom(), measure());
    wordMarker.setOffset([left, top]);
  };
  map.on("moveend", placeWord);

  // The library jumps instead of sliding for someone who asked for less movement.
  const look = (how: "slide" | "jump", pin = chosen()) => {
    ours = lookAt(pin, measure(), map.getZoom());
    const { around, zoom, x, y } = ours;
    const { width, height } = box.getBoundingClientRect();
    map.easeTo({
      center: around,
      zoom,
      offset: [x - width / 2, y - height / 2],
      duration: how === "slide" ? 500 : 0,
    });
  };

  map.on("movestart", ({ originalEvent }) => {
    if (originalEvent) ours = null;
  });
  map.on("resize", () => {
    if (ours) look("jump");
  });
  look("jump");
  placeWord();

  // One missing or slow tile only leaves a gap. The check below tells if there is anything at all.
  // The library only tells that it is done in a new frame, and a failure alone does not ask for one.
  map.on("error", () => {
    map.triggerRepaint();
  });
  await Promise.race([map.once("load"), new Promise((done) => setTimeout(done, GIVE_UP_MS))]);
  if (!map.queryRenderedFeatures().length) throw new Error("The map is empty");

  const mark = () => {
    const now = chosen();
    pins.forEach((pin, i) => {
      buttons[i]?.setAttribute("aria-current", String(pin === now));
    });
    if (now) stopAt(pins.indexOf(now));
    // Only now that the map has loaded, because the check above would take the line for a map.
    const to = now ?? (pins.length === 1 ? pins[0] : null);
    const way = map.getSource("way");
    if (way instanceof GeoJSONSource) void way.setData(lineTo(at, to?.place ?? null));
    return now;
  };
  // Someone may have chosen one while the map was loading.
  mark();

  return {
    choose: () => {
      const now = mark();
      // Also with none: what the card made room for is in other places again, and would cover the pin or
      // the person.
      if (now || ours) look("slide");
      if (!now) placeWord();
    },
    look,
  };
}
