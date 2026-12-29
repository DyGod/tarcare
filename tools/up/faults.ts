// What a visitor of the site would find wrong now. It only reads: a look-up of a spot is not counted as
// a search, and nothing is written.
interface Look {
  path: string;
  // Sent to the API as JSON. Without it, this asks for a page.
  body?: unknown;
  faultIn: (text: string, headers: Headers) => string | false;
}

const ROBOTS_META = /<meta\b(?=[^>]*\bname=["']?(robots|googlebot)\b)[^>]*>/gi;

const pageAt = (path: string): Look => ({
  path,
  faultIn: (text, headers) => {
    // Only our own page has this, and new words on the page do not change it.
    if (!text.includes(`<link rel="canonical" href="https://tarcare.com${path}">`))
      return "is not our page";
    // Only of a page. The API may say it too, and that is no fault.
    const forRobots = [headers.get("X-Robots-Tag"), ...(text.match(ROBOTS_META) ?? [])];
    return /noindex|none/i.test(forRobots.join()) && "tells search engines to leave it out";
  },
});

// The slug of a hospital is its number. When this one goes away, the test of the built site fails.
const HOSPITAL = "659";

const spotAt = (slug: string): Look => ({
  path: "/api/places",
  body: { slug },
  faultIn: (text) => !text.includes(`"slug":"${slug}"`) && `does not find ${slug}`,
});

const LOOKS: Look[] = [
  pageAt("/"),
  pageAt(`/hospitals/${HOSPITAL}/`),
  {
    path: "/robots.txt",
    faultIn: (text) => {
      // Whoever the rule is for, because we let every robot in.
      if (/^\s*disallow\s*:\s*(\/\*?|\*)\s*(#.*)?$/im.test(text))
        return "keeps robots away from every page";
      return (
        !/^\s*sitemap:\s*https:\/\/tarcare\.com\/\S/im.test(text) && "does not name the sitemap"
      );
    },
  },
  // Both need the Worker and the database. A town comes from the table of spots, and a hospital from the
  // places and listings that every search needs.
  spotAt("pasig"),
  spotAt(HOSPITAL),
];

async function faultOf({ path, body, faultIn }: Look, site: string, ask: typeof fetch) {
  try {
    const answer = await ask(new URL(path, site), {
      ...(body !== undefined && {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
    const text = await answer.text();
    const fault =
      answer.status === 200 ? faultIn(text, answer.headers) : `answers ${answer.status}`;
    return fault && `${path} ${fault}`;
  } catch (error) {
    // "fetch failed" alone does not say why.
    const why = error instanceof Error ? (error.cause ?? error) : error;
    return `${path} does not answer: ${String(why)}`;
  }
}

export async function faultsOf(site: string, ask = fetch) {
  const faults = await Promise.all(LOOKS.map((look) => faultOf(look, site, ask)));
  return [...new Set(faults.filter((fault) => fault !== false))];
}
