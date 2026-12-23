/**
 * Offline play. This keeps one page and the files it needs, and nothing else:
 * no account pages and no API replies are ever stored, so a shared computer
 * never shows one player another's data.
 */
const KIT = "offline-kit-v1";
const PAGE = "/offline";
const STATIC = "/_next/static/";

async function save(urls) {
  const cache = await caches.open(KIT);
  const page = await fetch(PAGE, { cache: "no-store", credentials: "omit" });
  if (!page.ok) return;
  const html = await page.clone().text();
  const named = [...html.matchAll(/\/_next\/static\/[^"'\\\s)]+/g)].map(([path]) => path);
  const wanted = [...new Set([...named, ...urls.map((url) => new URL(url, location.origin)).filter((u) => u.origin === location.origin && u.pathname.startsWith(STATIC)).map((u) => u.pathname + u.search)])];
  await Promise.all(
    wanted.map(async (path) => {
      if (await cache.match(path)) return;
      const reply = await fetch(path);
      if (reply.ok) await cache.put(path, reply);
    }),
  );
  // Stored last, so the page is never newer than its files.
  await cache.put(PAGE, page);
  if (urls.length === 0) return;
  // With the full list in hand, files from older versions can go.
  const keep = new Set([PAGE, ...wanted]);
  for (const request of await cache.keys()) {
    const { pathname, search } = new URL(request.url);
    if (!keep.has(pathname + search)) await cache.delete(request);
  }
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(save([]));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("offline-kit-") && name !== KIT) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "keep") return;
  event.waitUntil(save(event.data.urls).then(() => event.ports[0]?.postMessage("kept"), () => {}));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (await caches.match(PAGE)) ?? Response.error()));
  } else if (url.pathname.startsWith(STATIC)) {
    // These file names change whenever their content does, so a stored copy is never stale.
    event.respondWith(caches.match(url.pathname + url.search).then((stored) => stored ?? fetch(request)));
  }
});
