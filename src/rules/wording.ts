import { numberIn } from "./address.ts";
import { formatAbout, formatKm } from "./distance.ts";
import { choiceOf, memberOf, NO_HMO, type Hmo } from "./hmos.ts";
import {
  formatSaved,
  isAnswerTo,
  isUnnamed,
  statusOf,
  type AskedSpot,
  type Last,
  type Named,
  type Unnamed,
} from "./last.ts";
import { formatDay } from "./listings.ts";
import { isMatch, isPinned, REACH_KM, type FoundNearby, type NearbyPlace } from "./nearby.ts";
import { nameWithArea } from "./spots.ts";

// What the page says about a search and its results. A caller gives the facts, and never has to know
// which words fit a saved answer, a rough distance or a name that several places share.

// Without a choice, someone looks for only the nearest ER.
const wantedBy = (hmo: Hmo | null) =>
  !hmo ? "the nearest ER" : hmo === NO_HMO ? "all hospitals" : hmo.name;
const headingOf = (hmo: Hmo | null) =>
  !hmo ? "Nearest ER" : hmo === NO_HMO ? "All hospitals" : hmo.name;

// They may be somewhere else by now, so an old answer is never "near you".
function shortName(spot: AskedSpot, isSaved: boolean) {
  if (spot === "here") return isSaved ? "where you were" : "you";
  return "typed" in spot ? spot.typed : spot.name;
}
// For where nothing beside it says the area.
const fullName = (spot: AskedSpot, isSaved: boolean) =>
  spot === "here" || "typed" in spot ? shortName(spot, isSaved) : nameWithArea(spot);

export interface Results {
  answer: FoundNearby;
  // Null for only the nearest ER.
  hmo: Hmo | null;
  spot: Named;
  isSaved: boolean;
}

export function sayResults({ answer, hmo, spot, isSaved }: Results, today: Date) {
  const { er, infirmary } = answer;
  const places = hmo ? answer.places : [er];
  const member = memberOf(hmo);
  const near = shortName(spot, isSaved);
  // So that nobody thinks we mean the hospital they came from.
  const other = spot !== "here" && spot.others ? "other " : "";
  // Saved distances are from roughly where they were, so they are not shown as exact.
  const isRough = isSaved && spot === "here";
  const km = (place: NearbyPlace) => (isRough ? formatAbout : formatKm)(place.km);
  const nameAndKm = (place: NearbyPlace) =>
    `${place.name}, ${km(place)}${isRough ? " from where you were" : ""}`;

  const isNothing = !places.length;
  const isUnlisted = member !== null && !places.every(isMatch);

  function titled(): [title: string, note: string] {
    if (isNothing)
      return [
        `Nothing within ${REACH_KM} km`,
        `We have no ${other}hospital on our list near ${near}. The nearest ER is ${km(er)} away in a straight line. Some hospitals are still missing from our list.`,
      ];
    const old = isRough ? "Distances are from where you were then." : "";
    if (isUnlisted)
      return [
        `No ${other}${member.name} hospital confirmed near ${near}${isSaved ? "" : " yet"}`,
        `These are the nearest. Call and ask before you go. ${old}`.trim(),
      ];
    return [
      // A saved answer may be for something else than what was asked now, so it says what it is for.
      isSaved ? `${headingOf(hmo)} near ${near}` : `Near ${near}`,
      spot === "here" ? old : spot.area,
    ];
  }
  const [title, note] = titled();
  const isErPinned = isPinned(er, places);

  return {
    // The rows of the list, of which there can be none.
    places,
    title,
    note,
    // Nothing near is confirmed for their HMO, so the nearest of any kind show.
    isUnlisted,
    // An HMO can still exclude a hospital.
    hasHmo: member !== null,
    km,
    // Without an HMO, nobody could tell what was checked.
    checked: (place: NearbyPlace) =>
      hmo && place.checked ? formatDay(place.checked, today) : null,
    er: {
      // It has its own buttons above the list.
      isPinned: isErPinned,
      // On its own, the ER comes straight after the advice, so its name is not said twice.
      near: hmo ? `${nameAndKm(er)}${isErPinned ? "." : ""}` : "",
      inList: hmo && !isErPinned ? ", marked ER in the list." : "",
      phone: (isErPinned && er.phone?.show) || "",
    },
    infirmary: infirmary && nameAndKm(infirmary),
  };
}

// The bar above the results, which is there before they are.
export const sayAsked = (hmo: Hmo | null, spot: AskedSpot, isSaved: boolean) => ({
  what: headingOf(hmo),
  near: `near ${spot === "here" && !isSaved ? "my location" : fullName(spot, isSaved)}`,
});

// `hmo` is what the last results are shown for, which is null when only the nearest ER is wanted.
export const sayLast = (last: Last, hmo: Hmo | null, today: Date) =>
  `${headingOf(hmo)} near ${fullName(last.spot, true)}, ${formatSaved(last.at, today)}.`;

export const saySaved = (last: Last, asked: { hmo: Hmo | null; spot: AskedSpot }, today: Date) => ({
  at: `Saved ${formatSaved(last.at, today)}.`,
  // Only when they answer something else than what was asked now.
  other: isAnswerTo(last, asked.hmo?.id ?? null, asked.spot)
    ? null
    : `You asked for ${wantedBy(asked.hmo)} near ${fullName(asked.spot, false)}. Nothing is saved for that.`,
});

const UNKNOWN_PLACE = "We do not know the place in this link.";

interface Link {
  hmo: string | null;
  linked: boolean;
  er: boolean;
  spot: Named | Unnamed | null;
}

// What to know about the link they came with. `saved` is their own HMO.
export function sayLink({ hmo: id, linked, er, spot }: Link, saved: string | null) {
  const [hmo, own] = [choiceOf(id), choiceOf(saved)];
  const status = statusOf(spot);
  const isUnknown = linked && !er && !hmo;
  const isOther = linked && !er && own !== null && own !== hmo;
  const said = [
    status === "unknown" && UNKNOWN_PLACE,
    status === "shared" && isUnnamed(spot) && `Several places are called ${spot.typed}.`,
    isUnknown && "We do not know the HMO in this link.",
    isOther && hmo && `This link is for ${wantedBy(hmo)}`,
  ];
  return {
    text:
      isUnknown && status === "unknown"
        ? "We do not know the HMO or the place in this link."
        : said.filter(Boolean).join(" "),
    // The button that uses their own HMO in its place.
    useOwn: isOther ? (own === NO_HMO ? "Show all hospitals" : `Use ${own.name}`) : null,
    // Beside the HMOs only when the start under them could not say it first.
    besideHmos: !linked && status === "unknown" ? UNKNOWN_PLACE : "",
  };
}

// What the field on the start says. Never the words of a link, which anyone can write.
export function sayPlace(spot: Named | Unnamed | null): string | null {
  if (!spot || statusOf(spot)) return null;
  if (spot === "here") return "My location";
  if (!isUnnamed(spot)) return nameWithArea(spot);
  return numberIn(spot.slug) === null
    ? "The place in this link"
    : spot.typed.replace(/^the/, "The");
}

// Why the place of a link is no answer, for the sheet that asks for another.
export function sayWhyNot(spot: Named | Unnamed | null): string | null {
  if (!isUnnamed(spot) || !spot.status) return null;
  if (spot.status === "shared") return `Which ${spot.typed} do you mean?`;
  return numberIn(spot.slug) === null
    ? `${UNKNOWN_PLACE} Type a place instead.`
    : "We do not know where that hospital is. Type a place instead.";
}
