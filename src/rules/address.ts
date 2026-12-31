import { choiceOf } from "./hmos.ts";
import { slugOf } from "./words.ts";

// The two pages that find hospitals. On the second one, only the nearest ER is wanted, so it needs no HMO.
export const HOME = { path: "/", title: "HMO accredited hospitals near you: TarCare" };
export const ER = { path: "/er/", title: "ER near you: find the nearest emergency room: TarCare" };

// The second page is there in two languages. Search engines read only codes of two letters, so Filipino is
// "tl" for them. Someone with another language gets the page in English.
export const ER_VERSIONS = {
  en: ER.path,
  tl: "/pinakamalapit-na-er/",
  "x-default": ER.path,
};

// What one of our addresses says after its #. That part never reaches a server. Never add a position to
// it, because people send these to each other.
export interface Link {
  // "none" for every hospital. Null when it names no HMO, and "" when we do not know the one it names.
  hmo: string | null;
  // "here" for the position of the phone, or the slug of a spot. "" when it cannot be one.
  near: string | null;
  // They know the hospital in `near`, and want the others.
  others: boolean;
  map: boolean;
  // The number of the hospital it is about: the chosen one on the map, or the one of a report.
  at: number | null;
}

// The form after a tap on a card, which passes the hospital and the HMO along without this address saying
// so. It is no Link.
export const FROM_CARD = "#from-card";

// Just more than any slug has, so that a link can put no phone number and few words of its own on our page.
const MOST_IN_SLUG = 110;
const MOST_DIGITS = 6;

// The number of a hospital, which is also its slug. That of any other spot has a letter in it.
export function numberIn(text: string): number | null {
  return /^[1-9]\d{0,8}$/.test(text) ? Number(text) : null;
}

// Anyone can type it, so it may have capitals, accents and spaces.
function readNear(typed: string): string {
  const slug = typed.split(",").map(slugOf).filter(Boolean).join(",");
  // "-652" is not hospital 652, and a position is no spot.
  if (!/[a-z]/.test(slug) && numberIn(typed.trim()) === null) return "";
  const digits = slug.replace(/\D/g, "").length;
  return slug.length > MOST_IN_SLUG || digits > MOST_DIGITS ? "" : slug;
}

export const isSlug = (text: string) => text !== "" && text !== "here" && readNear(text) === text;

// Takes the part of the address after the #, or after the ? that some people type.
export function readAddress(part: string): Link {
  const said = new URLSearchParams(part.replace(/^[#?]/, ""));
  const hmo = said.get("hmo");
  const near = said.get("near");
  const isOn = (name: string) => said.get(name) === "1";
  return {
    hmo: hmo ? (choiceOf(hmo.trim().toLowerCase())?.id ?? "") : null,
    near: near ? readNear(near) : null,
    others: isOn("others"),
    map: isOn("map"),
    at: numberIn(said.get("at") ?? ""),
  };
}

// Everything in it is plain letters, digits, hyphens and commas, so nothing needs to be escaped.
export function hashOf({ hmo, near, others, map, at }: Partial<Link>): string {
  const said = [
    hmo && `hmo=${hmo}`,
    near && `near=${near}`,
    others && "others=1",
    map && "map=1",
    at && `at=${at}`,
  ].filter(Boolean);
  return said.length ? `#${said.join("&")}` : "";
}

export const sayingOf = (slug: string) =>
  slug
    .replace(/(^|[-,])(\w)/g, (_, before: string, letter: string) => before + letter.toUpperCase())
    .replaceAll("-", " ")
    .replaceAll(",", ", ");
