export interface Point {
  lat: number;
  lon: number;
}

export interface MappedPlace extends Point {
  id: string;
  names: string[];
  hospital: boolean;
}

export interface Match {
  place: MappedPlace;
  score: number;
  km: number;
  trust: "sure" | "check";
}

const SPELLED_OUT: Record<string, string> = {
  ST: "SAINT",
  STA: "SANTA",
  STO: "SANTO",
  DR: "DOCTOR",
  DRA: "DOCTOR",
  DOCTORS: "DOCTOR",
  HOSP: "HOSPITAL",
  MED: "MEDICAL",
  CTR: "CENTER",
  CENTRE: "CENTER",
  GEN: "GENERAL",
  MEM: "MEMORIAL",
  MEML: "MEMORIAL",
  PROV: "PROVINCIAL",
  DIST: "DISTRICT",
  MUN: "MUNICIPAL",
  NTRA: "NUESTRA",
  SRA: "SENORA",
  MT: "MOUNT",
};
const NO_MEANING = new Set(
  "THE OF AND A AN IN INC INCORPORATED CORP CORPORATION CO COMPANY LTD DE DEL LA LAS LOS NG SA".split(
    " ",
  ),
);

export function words(name: string): string[] {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/['’`]S\b/g, "S")
    .replace(/['’`]/g, "")
    .replace(/&/g, " AND ")
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
    .map((word) => SPELLED_OUT[word] ?? word)
    .filter((word) => !NO_MEANING.has(word));
}

export function distanceKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function oneLetterApart(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < Math.min(a.length, b.length) - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  return Math.max(a.length, b.length) - start - end <= 1;
}

/** "A (B)" may be mapped as "A B", "A" or "B". */
function readings(name: string): string[][] {
  const inside = [...name.matchAll(/\((.*?)\)/g)].map((found) =>
    (found[1] ?? "").replace(/^FORMERLY( KNOWN AS)?/i, ""),
  );
  const outside = name.replace(/\(.*?\)/g, " ");
  // One word in brackets is an acronym or a branch, too little to match on.
  return [words(name), words(outside), ...inside.map(words).filter((list) => list.length > 1)];
}

const NEAR_KM = 25;
const SURE = 0.85;
const CHECK = 0.6;

/** Finds the mapped place that is most likely the listed one, near the town it is listed in. */
export function matcher(mapped: MappedPlace[]) {
  const candidates = mapped.map((place) => ({ place, names: place.names.map(words) }));
  const seenIn = new Map<string, number>();
  for (const { names } of candidates)
    for (const word of new Set(names.flat())) seenIn.set(word, (seenIn.get(word) ?? 0) + 1);
  // A rare word says more about which hospital it is than "medical" or "center" does.
  const weight = (word: string) => Math.log(1 + candidates.length / (seenIn.get(word) ?? 1));
  const total = (list: string[]) => list.reduce((sum, word) => sum + weight(word), 0);

  const likeness = (a: string[], b: string[]) => {
    const left = [...b];
    let shared = 0;
    for (const word of a) {
      const i = left.findIndex((other) => oneLetterApart(word, other));
      const other = left[i];
      if (other === undefined) continue;
      shared += weight(word) + weight(other);
      left.splice(i, 1);
    }
    return shared / (total(a) + total(b) || 1);
  };

  return (name: string, town: Point, kind?: "hospital" | "infirmary"): Match | null => {
    const wanted = readings(name);
    const found = candidates
      .map(({ place, names }) => ({
        place,
        km: distanceKm(town, place),
        score: Math.max(...names.flatMap((other) => wanted.map((one) => likeness(one, other)))),
      }))
      .filter(({ km, score }) => km <= NEAR_KM && score >= CHECK)
      .sort(
        (a, b) =>
          b.score - a.score || Number(b.place.hospital) - Number(a.place.hospital) || a.km - b.km,
      );
    const best = found[0];
    if (!best) return null;
    const rival = found.find(
      (other) => best.score - other.score < 0.05 && distanceKm(best.place, other.place) > 0.5,
    );
    const wrongKind = kind === "hospital" && !best.place.hospital;
    return { ...best, trust: best.score >= SURE && !rival && !wrongKind ? "sure" : "check" };
  };
}

/** Two listed places cannot be one mapped place, so all but the clear best need a check. */
export function settleClaims(claims: (Match | null)[]): (Match | null)[] {
  const byPlace = Map.groupBy(
    claims.filter((claim) => claim !== null),
    (claim) => claim.place.id,
  );
  return claims.map((claim) => {
    if (!claim) return null;
    const rivals = (byPlace.get(claim.place.id) ?? []).filter((other) => other !== claim);
    const clearBest = rivals.every((other) => claim.score - other.score >= 0.05);
    return clearBest ? claim : { ...claim, trust: "check" };
  });
}
