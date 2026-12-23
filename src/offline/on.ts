/**
 * The service worker: it opens the site without a signal after a first visit. Asked for a page, it
 * tries the network first, so a new version shows at once. A saved page goes only with its own
 * files. It never touches the API: src/browser/saved.ts keeps the last results.
 */
declare const self: ServiceWorkerGlobalScope;
/** The build writes these at the top. The version changes when any of the files does. */
declare const VERSION: string;
declare const FILES: string[];
/** Each page with the mark that the build put in it. */
declare const PAGES: Record<string, string>;

const LIMIT_MS = 3_000;

/** All or nothing. When it fails, the version before stays, and the next visit tries again. */
async function save() {
  const cache = await caches.open(VERSION);
  try {
    const all = [...Object.keys(PAGES), ...FILES];
    await cache.addAll(all.map((file) => new Request(file, { cache: "no-cache" })));
    for (const [page, mark] of Object.entries(PAGES)) {
      const html = await (await cache.match(page))?.text();
      // During a deploy the server can still send a page of the other version.
      if (!html?.includes(mark)) throw new Error(`${page} is not from this version.`);
    }
  } catch (error) {
    await caches.delete(VERSION);
    throw error;
  }
  await self.skipWaiting();
}

/** Keeps one older version, for a tab that is still open on it. */
async function tidy() {
  const versions = (await caches.keys()).filter((version) => version !== VERSION);
  await Promise.all(versions.slice(0, -1).map((version) => caches.delete(version)));
  await self.registration.navigationPreload.enable();
}

/** When the phone's storage fails, the network still works. */
const kept = (file: Request | string, where?: MultiCacheQueryOptions) =>
  caches.match(file, where).catch(() => undefined);

async function openPage(page: string, { request, preloadResponse }: FetchEvent): Promise<Response> {
  const answer = async () =>
    ((await preloadResponse) as Response | undefined) ?? (await fetch(request));
  const saved = await kept(page, { cacheName: VERSION });
  if (!saved) return answer();
  const load = async () => {
    const response = await answer();
    if (response.status >= 500) return saved;
    // The signal can also die halfway, so the page only counts when all of it is here.
    return response.ok ? new Response(await response.arrayBuffer(), response) : response;
  };
  return Promise.race([
    load().catch(() => saved),
    new Promise<Response>((done) => setTimeout(done, LIMIT_MS, saved)),
  ]);
}

const openFile = async (request: Request) => (await kept(request)) ?? fetch(request);

/** Chrome has it, and TypeScript does not know it yet. */
interface Routed extends ExtendableEvent {
  addRoutes?: (route: object) => Promise<void>;
}

self.addEventListener("install", (event: Routed) => {
  event.waitUntil(save());
  // Without this, Chrome asks for those pages twice: once ahead of this worker and once after it.
  void event.addRoutes?.({ condition: { urlPattern: "/hospitals/*" }, source: "network" });
});
self.addEventListener("activate", (event) => {
  event.waitUntil(tidy());
});
self.addEventListener("fetch", (event) => {
  const { origin, pathname } = new URL(event.request.url);
  const page = pathname.endsWith("/") ? pathname : `${pathname}/`;
  if (event.request.mode === "navigate") {
    // The browser opens the other pages by itself, and then says itself when there is no signal.
    if (Object.hasOwn(PAGES, page)) event.respondWith(openPage(page, event));
  } else if (origin === self.origin && pathname.startsWith("/_astro/"))
    event.respondWith(openFile(event.request));
});
