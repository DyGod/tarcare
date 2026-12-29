// What a visitor of the site would find wrong now. It only reads: a look-up of a town is not counted as
// a search, and nothing is written.
interface Look {
  path: string;
  // Sent to the API as JSON. Without it, this asks for a page.
  body?: unknown;
  isRight: (text: string) => boolean;
  otherwise: string;
}

// Only our own page has this, and new words on the page do not change it.
const isOurs = (path: string): Look => ({
  path,
  isRight: (text) => text.includes(`<link rel="canonical" href="https://tarcare.com${path}">`),
  otherwise: "is not our page",
});

const LOOKS: Look[] = [
  isOurs("/"),
  isOurs("/hospitals/659/"),
  {
    path: "/robots.txt",
    // Whoever the rule is for, because we let every robot in.
    isRight: (text) => !/^\s*disallow:\s*\/\*?\s*(#.*)?$/im.test(text),
    otherwise: "keeps robots away from every page",
  },
  {
    path: "/robots.txt",
    isRight: (text) => /^\s*sitemap:\s*https:\/\/tarcare\.com\/\S/im.test(text),
    otherwise: "does not name the sitemap",
  },
  {
    // Needs both the Worker and the database.
    path: "/api/places",
    body: { slug: "pasig" },
    isRight: (text) => text.includes('"slug":"pasig"'),
    otherwise: "does not find Pasig",
  },
];

// A page can say it here too, and not only in a header.
const ROBOTS_META = /<meta\b[^>]*\b(robots|googlebot)\b[^>]*>/gi;

async function faultOf({ path, body, isRight, otherwise }: Look, site: string, ask: typeof fetch) {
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
    if (answer.status !== 200) return `${path} answers ${answer.status}`;
    const forRobots = [answer.headers.get("X-Robots-Tag"), ...(text.match(ROBOTS_META) ?? [])];
    if (/noindex|none/i.test(forRobots.join()))
      return `${path} tells search engines to leave it out`;
    return isRight(text) ? null : `${path} ${otherwise}`;
  } catch (error) {
    // "fetch failed" alone does not say why.
    const why = error instanceof Error ? (error.cause ?? error) : error;
    return `${path} does not answer: ${String(why)}`;
  }
}

export async function faultsOf(site: string, ask = fetch) {
  const faults = await Promise.all(LOOKS.map((look) => faultOf(look, site, ask)));
  return [...new Set(faults.filter((fault) => fault !== null))];
}
