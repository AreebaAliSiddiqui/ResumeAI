/*
 * Keeps one page available without a connection: /offline, which opens the resumes that the app
 * saved on this device. Every other page needs the server, so nothing else is cached. Requests to
 * the API are never touched, as their replies are private.
 */
const SHELL = 'tailor-shell-v1';
const FONTS = 'tailor-fonts-v1';
const OFFLINE_PAGE = '/offline';

/** Stores the offline page with the scripts, styles and fonts it names, and drops older ones. */
async function saveOfflinePage() {
  const page = await fetch(OFFLINE_PAGE, { cache: 'no-store', credentials: 'omit' });
  if (!page.ok || page.redirected) return;
  const html = await page.clone().text();
  const cache = await caches.open(SHELL);
  const wanted = new Set(
    [...html.matchAll(/static\/(?:chunks|css|media)\/[\w./()%[\]@~-]+?\.(?:js|css|woff2)/g)].map(
      ([path]) => new URL(`/_next/${path}`, location.origin).href,
    ),
  );
  const load = async (url) => {
    const known = await cache.match(url);
    if (known) return known;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    await cache.put(url, response.clone());
    return response;
  };
  for (const url of [...wanted].filter((item) => item.endsWith('.css'))) {
    const css = await (await load(url)).text();
    for (const [, file] of css.matchAll(
      /url\(["']?([^"')]+latin-(?:wght|\d+)-normal[^"')]*\.woff2)/g,
    )) {
      wanted.add(new URL(file, url).href);
    }
  }
  await Promise.all([...wanted].map(load));
  // Last, so that the saved page never names a file that is missing.
  await cache.put(OFFLINE_PAGE, page);
  for (const request of await cache.keys()) {
    if (!wanted.has(request.url) && new URL(request.url).pathname !== OFFLINE_PAGE) {
      await cache.delete(request);
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(saveOfflinePage().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('tailor-') && name !== SHELL && name !== FONTS) {
          await caches.delete(name);
        }
      }
      await self.clients.claim();
    })(),
  );
});

// Sent once per visit, as a release changes the page and its files but not this script.
self.addEventListener('message', (event) => {
  if (event.data === 'refresh') event.waitUntil(saveOfflinePage().catch(() => undefined));
});

async function openPage(request, url) {
  try {
    return await fetch(request);
  } catch (error) {
    const saved = await caches.match(OFFLINE_PAGE);
    if (!saved) throw error;
    if (url.pathname === OFFLINE_PAGE) return saved;
    const from = encodeURIComponent(url.pathname + url.search);
    return Response.redirect(`${OFFLINE_PAGE}?from=${from}`, 302);
  }
}

/** The fonts of a resume come from the API and never change. */
async function openFont(request) {
  const cache = await caches.open(FONTS);
  const saved = await cache.match(request.url);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok && response.type !== 'opaque') await cache.put(request.url, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const own = url.origin === location.origin;
  if (request.mode === 'navigate') {
    if (own) event.respondWith(openPage(request, url));
  } else if (own && url.pathname.startsWith('/_next/static/')) {
    event.respondWith(caches.match(request.url).then((saved) => saved ?? fetch(request)));
  } else if (request.destination === 'font' && (!own || url.pathname.startsWith('/v1/'))) {
    event.respondWith(openFont(request));
  }
});
