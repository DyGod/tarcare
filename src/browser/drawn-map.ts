import {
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
import { firstPins, pinText, type Pin } from "../rules/pins.ts";
import styles from "../styles/map.css?inline";
import { GIVE_UP_MS } from "./page.ts";

/** What to draw, and where. */
interface Wanted {
  box: HTMLElement;
  /** The credit and the card of the chosen place. They can cover the bottom of the box. */
  foot: HTMLElement;
  /** Our own buttons that stand on the map. */
  buttons: HTMLElement[];
  at: Point;
  /** What it says at that point: "You", or the name of a place. */
  you: string;
  pins: Pin[];
  /** Where the part of the screen starts that nothing covers. */
  top: () => number;
  chosen: () => Pin | null;
  choose: (pin: Pin, from: HTMLElement) => void;
}

export interface Drawn {
  /** Marks the pin that is chosen now. */
  mark: () => void;
  /** Shows the person with that place, or as at first when nothing is chosen. */
  frame: (how: "slide" | "jump") => void;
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
    // Its number stands beside the mark.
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

/**
 * The map itself. Only map.ts imports this file, and only after a tap, because the library in it is
 * many times larger than the rest of the site. It fails when nothing but the pins could be shown.
 * Aborting removes the map.
 */
export async function drawMap(
  { box, foot, buttons: ours, at, you, pins, top, chosen, choose }: Wanted,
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
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");
  const zoom = box.querySelector<HTMLElement>(".maplibregl-ctrl-group");

  /** The sizes in map.css follow the size of the text, so what is kept free does too. */
  const rem = (count: number) =>
    count * parseFloat(getComputedStyle(document.documentElement).fontSize);
  const rise = ({ floor }: Pin) => rem(FLOOR_REM * floor);

  const buttons = pins.map((pin) => {
    const button = pinFor(pin, choose);
    new Marker({ element: button, anchor: "bottom-left", offset: [0, -rise(pin)] })
      .setLngLat(pin.place)
      .addTo(map);
    // The keyboard can reach a pin that is outside the part in view.
    button.addEventListener("focus", () => {
      if (button.matches(":focus-visible") && !isClear(pin)) frame("slide", pin);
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

  const dot = document.createElement("div");
  dot.className = "you";
  new Marker({ element: dot }).setLngLat(at).addTo(map);
  const word = document.createElement("div");
  word.className = "you-name";
  word.textContent = you;
  const wordMarker = new Marker({ element: word, anchor: "top-left" }).setLngLat(at).addTo(map);

  const markOf = (pin: Pin): Mark => {
    const { offsetWidth: right = 0, offsetHeight = 0 } = buttons[pins.indexOf(pin)] ?? {};
    const bottom = -rise(pin);
    return { place: pin.place, covers: { left: 0, top: bottom - offsetHeight, right, bottom } };
  };
  /** The word goes under the dot, or to the side of it with the fewest pins. */
  const wordAt = (zoom: number): Box => {
    const [width, height, near] = [word.offsetWidth, word.offsetHeight, rem(0.75)];
    const sides = [
      [-near, near],
      [-near - width, -height / 2],
      [near - width, -near - height],
      [near, -height / 2],
      [-near, rem(1.5)],
    ].map(([left = 0, top = 0]) => ({ left, top, right: left + width, bottom: top + height }));
    const standing = pins.map((pin) => {
      const { place, covers } = markOf(pin);
      const { x, y } = pixelsFrom(at, place, zoom);
      return moved(covers, x, y);
    });
    const covered = (side: Box) => standing.filter((pin) => touch(side, pin)).length;
    return sides.reduce((best, side) => (covered(side) < covered(best) ? side : best));
  };
  const placeWord = () => {
    const { left, top } = wordAt(map.getZoom());
    wordMarker.setOffset([left, top]);
  };
  map.on("zoomend", placeWord);

  /** What is free for pins, and the buttons and the credit in and around it. */
  const measure = () => {
    const whole = box.getBoundingClientRect();
    const within = (one: Element) => moved(toBox(one), -whole.left, -whole.top);
    const credit = foot.firstElementChild ?? foot;
    // The page can have moved the top of the map off a small screen, to show the card.
    const above = chosen() ? Math.max(0, top() - whole.top) : 0;
    const room = {
      left: 0,
      top: above < whole.height / 2 ? above : 0,
      right: whole.width,
      bottom: Math.min(whole.height, within(foot).top),
    };
    return { room, taken: [...ours, ...(zoom ? [zoom] : []), credit].map(within) };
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

  /** The person looks at a part they went to themselves. */
  let isTheirs = false;
  /** The library jumps instead of sliding for someone who asked for less movement. */
  const frame = (how: "slide" | "jump", pin = chosen()) => {
    isTheirs = false;
    const { room, taken } = measure();
    const mine = (level: number): Mark[] => [
      {
        place: at,
        covers: { left: -rem(0.75), top: -rem(0.75), right: rem(0.75), bottom: rem(0.75) },
      },
      { place: at, covers: wordAt(level) },
    ];
    const others = pin ? [] : pins.map(markOf);
    const look = (around: Point, marks: (level: number) => Mark[]) =>
      viewOf(around, marks, others, room, taken);
    let around = at;
    let view: View | null = null;
    for (const shown of pin ? [[pin]] : firstPins(pins)) {
      const next = look(at, (level) => [...mine(level), ...shown.map(markOf)]);
      if (next && (!view || next.blocked < view.blocked)) view = next;
      if (view?.blocked === 0) break;
    }
    // Without room for the person too, the hospital matters most.
    const most = pin ?? pins.find(({ isEr }) => isEr);
    if (!view && most) {
      around = most.place;
      view = look(around, () => [markOf(most)]);
    }
    const { width, height } = box.getBoundingClientRect();
    map.easeTo({
      center: around,
      ...(view && { zoom: view.zoom, offset: [view.x - width / 2, view.y - height / 2] }),
      duration: how === "slide" ? 500 : 0,
    });
  };

  /** A double tap on a pin is for that hospital, not to come closer. */
  map.getCanvasContainer().addEventListener(
    "pointerdown",
    ({ target }) => {
      const isPin = target instanceof Element && target.closest(".pin");
      map.doubleClickZoom[isPin ? "disable" : "enable"]();
    },
    { capture: true },
  );
  map.on("movestart", ({ originalEvent }) => {
    if (originalEvent) isTheirs = true;
  });
  // As when the phone is turned.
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
      placeWord();
    },
    frame,
  };
}
