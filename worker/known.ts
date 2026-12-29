import type { Place } from "../src/rules/nearby.ts";

interface PlaceRow extends Omit<Place, "phone" | "checked"> {
  area: string;
  phone_show: string | null;
  phone_dial: string | null;
}
interface ListingRow {
  place: number;
  hmo: string;
  checked: string;
}

interface Known {
  places: Omit<Place, "checked">[];
  // For each HMO, the day each place that lists it was checked.
  checkedFor: Map<string, Map<number, string>>;
  // By number, with the area: the town and its province, because some towns share a name. An answer about
  // what is near does not have it.
  rows: Map<number, PlaceRow>;
}

const KEEP_MS = 5 * 60_000;
// A read that hangs must not hold up everyone who comes after it.
const SHARE_MS = 5_000;

async function read(db: D1Database): Promise<Known> {
  // Together, so that the places and the listings are of the same moment.
  const [places, listings] = (await db.batch([
    db.prepare("SELECT * FROM places"),
    db.prepare("SELECT place, hmo, checked FROM listings"),
  ])) as [D1Result<PlaceRow>, D1Result<ListingRow>];
  // While it is being filled. Then the next person must not get this answer too.
  if (!places.results.length) throw new Error("The database has no places.");
  const checkedFor = new Map<string, Map<number, string>>();
  for (const { place, hmo, checked } of listings.results) {
    const days = checkedFor.get(hmo) ?? new Map<number, string>();
    checkedFor.set(hmo, days.set(place, checked));
  }
  return {
    rows: new Map(places.results.map((row) => [row.id, row])),
    places: places.results.map(({ phone_show: show, phone_dial: dial, area: _, ...row }) => ({
      ...row,
      phone: show && dial ? { show, dial } : null,
    })),
    checkedFor,
  };
}

// Keeps every place and listing in memory for 5 minutes. The plan includes a number of row reads,
// and one search would use a thousand of them. A published change can take as long to show.
export function remembered() {
  let latest: { known: Promise<Known>; until: number } | null = null;
  return (db: D1Database, request: Pick<ExecutionContext, "waitUntil">): Promise<Known> => {
    if (latest && Date.now() < latest.until) return latest.known;
    const mine = { known: read(db), until: Date.now() + SHARE_MS };
    latest = mine;
    const settled = mine.known.then(
      () => {
        mine.until = Date.now() + KEEP_MS;
      },
      () => {
        mine.until = 0;
      },
    );
    // Others may be waiting for this read, so it goes on when the person who began it leaves.
    request.waitUntil(settled);
    return mine.known;
  };
}
