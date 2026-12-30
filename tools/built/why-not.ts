import type { Site, SiteName } from "../../src/data/site.ts";
import { pageOf } from "../../src/rules/hospital.ts";

// This file in the build is public, and gives nothing away.
export const BUILT_FROM = "built-from.json";
export interface Data {
  site: SiteName;
  sample: boolean;
  // Of the rows that the database must have too, worked out from what the pages show.
  mark: string;
  // Of everything on the pages. The database has no street, no place that is not on the map, and no list
  // of the towns with a page.
  pages: string;
  // The commit and what is not in it yet, because other code can show the same data in another way.
  code: string;
  townList: string;
}
export interface BuiltFrom extends Data {
  // `missing` are the checked places whose page has no picture of its position and look as they are now.
  pictures: { madeUp: boolean; missing: number[] };
}

// Why these pages must not go on this site, or null when they may. It reads our files only when the
// pages are for this site, and the database last.
export async function whyNot(
  built: BuiltFrom,
  site: Pick<Site, "name" | "deploy">,
  now: () => Data,
  markInDatabase: () => string | Promise<string>,
): Promise<string | null> {
  const again = `Run \`${site.deploy}\`, which makes everything from the same files.`;
  if (built.sample) return `These pages have the made-up listings. ${again}`;
  if (built.site !== site.name)
    return `These pages are for the ${built.site} site, and this is the ${site.name} site. ${again}`;
  const { pictures, townList, mark, pages, code } = built;
  if (pictures.madeUp) return `These pages have made-up pictures. ${again}`;
  const [first] = pictures.missing;
  if (first !== undefined)
    return `There is no picture of ${pictures.missing.length} checked places as they are now, such as ${pageOf(first)}. Run \`pnpm pictures\`, then \`${site.deploy}\`.`;
  const wanted = now();
  if (townList !== wanted.townList)
    return `These pages have a made-up list of town pages. ${again}`;
  if (pages !== wanted.pages)
    return `A place, a listing or the list of town pages changed after these pages were built. ${again}`;
  if (code !== wanted.code) return `These pages were built from other code. ${again}`;
  if (mark !== (await markInDatabase()))
    return `These pages and the database do not have the same data. ${again}`;
  return null;
}
