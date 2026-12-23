/**
 * The service worker: it opens the site without a signal after a first visit. Asked for a page, it
 * tries the network first, so a new version shows at once. A saved page goes only with its own
 * files. It never touches the API: src/browser/saved.ts keeps the last results.
 */
declare const self: ServiceWorkerGlobalScope;
/** The build writes these two at the top. The version changes when any of the files does. */
declare const VERSION: string;
declare const FILES: string[];

const LIMIT_MS = 3_000;
const BUILT = /\/_astro\/[^"]+/g;

/** All or nothing. When it fails, the version before stays, and the next visit tries again. */
async function save() {
  const cache = await caches.open(VERSION);
  try {
    await cache.addAll(FILES.map((file) => new Request(file, { cache: "no-cache" })));
    for (const page of FILES.filter((file) => file.endsWith("/"))) {
      const html = await (await cache.match(page))?.text();
      // During a deploy the server can still send a page of the other version.
      if (!html?.match(BUILT)?.every((file) => FILES.includes(file)))
        throw new Error(`${page} is not from this version.`);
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

async function openPage({ request, preloadResponse }: FetchEvent): Promise<Response> {
  const load = async () =>
    ((await preloadResponse) as Response | undefined) ?? (await fetch(request));
  const { pathname } = new URL(request.url);
  const page = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const saved = await kept(page, { cacheName: VERSION });
  if (!saved) return load();
  return Promise.race([
    load().then(
      (response) => (response.status >= 500 ? saved : response),
      () => saved,
    ),
    new Promise<Response>((done) => setTimeout(done, LIMIT_MS, saved)),
  ]);
}

const openFile = async (request: Request) => (await kept(request)) ?? fetch(request);

self.addEventListener("install", (event) => {
  event.waitUntil(save());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(tidy());
});
self.addEventListener("fetch", (event) => {
  const { origin, pathname } = new URL(event.request.url);
  if (event.request.mode === "navigate") event.respondWith(openPage(event));
  else if (origin === self.origin && pathname.startsWith("/_astro/"))
    event.respondWith(openFile(event.request));
});
