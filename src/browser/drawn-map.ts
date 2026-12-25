import {
  Map as LibraryMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type FillLayerSpecification,
  type FilterSpecification,
  type LayerSpecification,
  type StyleSpecification,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { formatKm, type Point } from "../rules/distance.ts";
import { kindLabel } from "../rules/nearby.ts";
import {
  FARTHEST,
  moved,
  pixelsFrom,
  touch,
  viewOf,
  type Box,
  type Mark,
  type View,
} from "../rules/frame.ts";
import { firstPins, pinText, withEr, type Pin } from "../rules/pins.ts";
import styles from "../styles/map.css?inline";
import { GIVE_UP_MS } from "./page.ts";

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
  mark: () => void;
  // Shows the person with that place, or as at first when nothing is chosen.
  frame: (how: "slide" | "jump") => void;
}

const STEPS = new Map([
  ["ArrowRight", 1],
  ["ArrowDown", 1],
  ["ArrowLeft", -1],
  ["ArrowUp", -1],
]);

// From one pin to the next one above it at the same position, so that both can be read.
const FLOOR_REM = 2.375;

const TILES = "https://tiles.openfreemap.org";

// Our own colours and few words, so that the pins stand out.
function mapStyle(): StyleSpecification {
  const tokens = getComputedStyle(document.documentElement);
  const color = (name: string) => tokens.getPropertyValue(`--${name}`).trim();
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
  return {
    version: 8,
    glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
    sources: { osm: { type: "vector", url: `${TILES}/planet` } },
    layers: [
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

// Everything that is ours to send, so that only the map's own server is left to wait for.
export async function prepare() {
  // The library asks for it again, and then it is already here.
  const response = await fetch(workerUrl);
  if (!response.ok) throw new Error("The map has no worker");
  await response.arrayBuffer();
}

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
  const map = new LibraryMap({
    container: box,
    style: mapStyle(),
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

  // The sizes in map.css follow the size of the text, so what is kept free does too.
  const rem = (count: number) =>
    count * parseFloat(getComputedStyle(document.documentElement).fontSize);
  // A pin points at its place with one corner and leans away from the person, so that it never stands
  // on them, however far away the map is.
  const leans = ({ place }: Pin) => ({ left: place.lon < at.lon, down: place.lat < at.lat });
  const rise = (pin: Pin) => rem(FLOOR_REM * pin.floor) * (leans(pin).down ? 1 : -1);

  const buttons = pins.map((pin) => {
    const button = pinFor(pin, choose);
    const { left, down } = leans(pin);
    const anchor = `${down ? "top" : "bottom"}-${left ? "right" : "left"}` as const;
    new Marker({ element: button, anchor, offset: [0, rise(pin)] }).setLngLat(pin.place).addTo(map);
    // The keyboard can reach a pin that is outside the part in view.
    button.addEventListener("focus", () => {
      if (button.matches(":focus-visible") && !isClear(pin)) frame("slide", pin);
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

  const markOf = (pin: Pin): Mark => {
    const { offsetWidth = 0, offsetHeight = 0 } = buttons[pins.indexOf(pin)] ?? {};
    const { left, down } = leans(pin);
    const covers = { left: 0, top: 0, right: offsetWidth, bottom: offsetHeight };
    const y = rise(pin) - (down ? 0 : offsetHeight);
    return { place: pin.place, covers: moved(covers, left ? -offsetWidth : 0, y) };
  };
  // Where the word can go: under the dot, beside it or over it.
  const sides = (): Box[] => {
    const [width, height, near] = [word.offsetWidth, word.offsetHeight, rem(0.75)];
    return [
      [-near, near],
      [-near - width, -height / 2],
      [near - width, -near - height],
      [near, -height / 2],
      [-near, rem(1.5)],
    ].map(([left = 0, top = 0]) => ({ left, top, right: left + width, bottom: top + height }));
  };
  const pinsOn = (side: Box, zoom: number, among = pins) =>
    among.filter((pin) => {
      const { place, covers } = markOf(pin);
      const { x, y } = pixelsFrom(at, place, zoom);
      return touch(side, moved(covers, x, y));
    }).length;
  // The side that the last view had room for. After the person moved the map, any with the fewest pins.
  let framedSide: Box | null = null;
  const placeWord = () => {
    const zoom = map.getZoom();
    const { left, top } =
      framedSide ??
      sides().reduce((best, side) => (pinsOn(side, zoom) < pinsOn(best, zoom) ? side : best));
    wordMarker.setOffset([left, top]);
  };
  map.on("moveend", placeWord);

  const measure = () => {
    const whole = box.getBoundingClientRect();
    const within = (one: Element) => moved(toBox(one), -whole.left, -whole.top);
    const shown = [...tools.children].filter((one) => one.getClientRects().length);
    return { room: within(free), taken: shown.map(within) };
  };
  const isClear = (pin: Pin) => {
    const { room, taken } = measure();
    const { place, covers } = markOf(pin);
    const { x, y } = map.project(place);
    const { left, top, right, bottom } = moved(covers, x, y);
    return (
      left >= room.left &&
      top >= room.top &&
      right <= room.right &&
      bottom <= room.bottom &&
      !taken.some((one) => touch(one, { left, top, right, bottom }))
    );
  };

  // The person looks at a part they went to themselves.
  let isTheirs = false;
  // The library jumps instead of sliding for someone who asked for less movement.
  const frame = (how: "slide" | "jump", pin = chosen()) => {
    isTheirs = false;
    const { room, taken } = measure();
    const others = pin ? [] : pins.map(markOf);
    const look = (around: Point, marks: Mark[]) => viewOf(around, marks, others, room, taken);
    const person: Mark = {
      place: at,
      covers: { left: -rem(0.75), top: -rem(0.75), right: rem(0.75), bottom: rem(0.75) },
    };
    let around = at;
    let view: View | null = null;
    framedSide = null;
    for (const shown of pin ? withEr(pin, pins) : firstPins(pins)) {
      // The word goes where it covers the fewest pins, first of all these, and then where the map can be
      // the closest.
      const [best] = sides()
        .flatMap((side) => {
          const next = look(at, [person, { place: at, covers: side }, ...shown.map(markOf)]);
          if (!next) return [];
          const [these, all] = [pinsOn(side, next.zoom, shown), pinsOn(side, next.zoom)];
          return { next, side, these, all };
        })
        .sort((a, b) => a.these - b.these || a.all - b.all || b.next.zoom - a.next.zoom);
      if (best && (!view || best.next.blocked < view.blocked)) {
        view = best.next;
        framedSide = best.side;
      }
      if (view?.blocked === 0) break;
    }
    // Without room for the person too, the hospital matters most.
    const most = pin ?? pins.find(({ isEr }) => isEr);
    if (!view && most) {
      around = most.place;
      const { left, right, top: over, bottom } = markOf(most).covers;
      view = look(around, [markOf(most)]) ?? {
        // It does not fit either, so its middle goes in the middle of what is free beside the buttons.
        zoom: map.getZoom(),
        x: (room.left + Math.min(...taken.map((one) => one.left)) - left - right) / 2,
        y: (room.top + room.bottom - over - bottom) / 2,
        blocked: 0,
      };
    }
    const { width, height } = box.getBoundingClientRect();
    map.easeTo({
      center: around,
      ...(view && { zoom: view.zoom, offset: [view.x - width / 2, view.y - height / 2] }),
      duration: how === "slide" ? 500 : 0,
    });
  };

  map.on("movestart", ({ originalEvent }) => {
    if (!originalEvent) return;
    isTheirs = true;
    framedSide = null;
  });
  map.on("resize", () => {
    if (!isTheirs) frame("jump");
  });
  frame("jump");
  placeWord();

  // One missing or slow tile only leaves a gap. The check below tells if there is anything at all.
  // The library only tells that it is done in a new frame, and a failure alone does not ask for one.
  map.on("error", () => {
    map.triggerRepaint();
  });
  await Promise.race([map.once("load"), new Promise((done) => setTimeout(done, GIVE_UP_MS))]);
  if (!map.queryRenderedFeatures().length) throw new Error("The map is empty");

  return {
    mark: () => {
      const now = chosen();
      pins.forEach((pin, i) => {
        buttons[i]?.setAttribute("aria-current", String(pin === now));
      });
      if (now) stopAt(pins.indexOf(now));
      // What the card made room for is in other places again, and would cover the pin or the person.
      else if (!isTheirs) frame("slide");
      placeWord();
    },
    frame,
  };
}
