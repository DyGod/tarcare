/** Takes the place of on.ts when saving is switched off. See "Offline" in docs/plan.md. */
declare const self: ServiceWorkerGlobalScope;

async function leave() {
  for (const version of await caches.keys()) await caches.delete(version);
  await self.registration.unregister();
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(leave());
});
