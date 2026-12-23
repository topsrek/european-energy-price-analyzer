/* Service worker of EEPA. The build replaces __ASSETS__ (see build/plugins.ts).
 *
 * It keeps the app itself (page shell, hashed assets and flags) available offline and nothing else.
 * Price files are cached by the app (src/utils/price-download.ts), so it can say when it shows
 * saved prices; /api/ requests never pass through here.
 *
 * The shell comes from the network whenever that answers, so a deploy is picked up on the next
 * visit. There is no skipWaiting: open tabs keep the chunks of their own version.
 */
const ASSETS = __ASSETS__;
const CACHE = 'eepa-app-v1';
const SHELL = '/';
const NAVIGATION_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const present = new Set((await cache.keys()).map((request) => new URL(request.url).pathname));
    // Hashed assets never change; the others (flags) are fetched again with every version.
    await Promise.all(ASSETS
      .filter((path) => !path.startsWith('/assets/') || !present.has(path))
      .map((path) => cache.add(path)));
    // Last, so a cached shell never refers to assets that are not cached yet.
    await cache.add(new Request(SHELL, { cache: 'no-cache' }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const current = new Set([SHELL, ...ASSETS]);
    const requests = await cache.keys();
    await Promise.all(requests
      .filter((request) => !current.has(new URL(request.url).pathname))
      .map((request) => cache.delete(request)));
    await self.registration.navigationPreload?.enable();
  })());
});

const openPage = async (event) => {
  const cached = () => caches.match(SHELL, { cacheName: CACHE });
  const network = (async () => (await event.preloadResponse) || fetch(event.request))();
  const timeout = new Promise((resolve) => setTimeout(resolve, NAVIGATION_TIMEOUT_MS));

  try {
    const response = await Promise.race([network, timeout]);
    if (response && response.status < 500) return response;
    return (await cached()) || (await network);
  } catch (error) {
    const shell = await cached();
    if (shell) return shell;
    throw error;
  }
};

const openAsset = async (request) =>
  (await caches.match(request.url, { cacheName: CACHE })) || fetch(request);

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/assets/') || ASSETS.includes(url.pathname)) {
    event.respondWith(openAsset(request));
  } else if (request.mode === 'navigate' && !url.pathname.startsWith('/api/') && !url.pathname.includes('.')) {
    event.respondWith(openPage(event));
  }
});
