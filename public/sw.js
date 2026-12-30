/*
 * Al-Basar AI (v6.4) – offline-first application shell.
 *
 * The service worker precaches the built HTML, its hashed JS/CSS bundles,
 * the Vite build manifest, local fonts, web manifest and install icons.
 * Same-origin runtime fetches are served cache-first, so school screening
 * continues with no network at all.
 *
 * Cross-origin requests (for example *.supabase.co cloud sync) are NEVER
 * intercepted or cached here: returning without respondWith() lets the
 * browser send them straight to the network (pass-through / network-only).
 * Local examination data therefore never depends on third-party responses.
 */
const CACHE_PREFIX = 'albasar-';
const CACHE_NAME = 'albasar-v64';

const OPTIONAL_APP_SHELL_FILES = [
  './manifest.webmanifest',
  './pwa-icon.svg',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
];

// Listen for messages from the page (SKIP_WAITING activation)
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const response = await fetch('./', { cache: 'reload' });
    if (!response.ok) throw new Error('Unable to cache the application shell.');
    await cache.put('./', response.clone());

    const html = await response.text();
    const assets = Array.from(html.matchAll(/(?:src|href)="([^"#]+\.(?:js|css)(?:\?[^"]*)?)"/g))
      .map((match) => new URL(match[1], self.location.href).href)
      .filter((url) => new URL(url).origin === self.location.origin);

    const optionalFiles = OPTIONAL_APP_SHELL_FILES
      .map((path) => new URL(path, self.location.href).href)
      .filter((url) => new URL(url).origin === self.location.origin);

    // Lazy-loaded stations are not referenced by index.html, so read the Vite
    // build manifest and cache every emitted chunk, stylesheet, font and asset.
    const manifestAssets = new Set();
    const manifestUrl = new URL('./manifest.json', self.location.href).href;
    try {
      const manifestResponse = await fetch(manifestUrl, { cache: 'reload' });
      if (manifestResponse.ok) {
        const manifestCopy = manifestResponse.clone();
        const manifest = await manifestResponse.json();
        await cache.put(manifestUrl, manifestCopy);
        Object.values(manifest).forEach((entry) => {
          const files = [entry.file, ...(entry.css || []), ...(entry.assets || [])];
          files.forEach((file) => {
            if (!file) return;
            const assetUrl = new URL(file, self.location.href);
            if (assetUrl.origin === self.location.origin) manifestAssets.add(assetUrl.href);
          });
        });
      }
    } catch {
      // The runtime cache still covers any local chunk the examiner has used.
    }

    const localAssets = new Set([...assets, ...optionalFiles, ...manifestAssets]);
    await Promise.all([...localAssets].map(async (url) => {
      try {
        const assetResponse = await fetch(url, { cache: 'reload' });
        if (assetResponse.ok) await cache.put(url, assetResponse);
      } catch {
        // An optional icon/manifest/font asset never blocks the offline shell.
      }
    }));

    // Do NOT auto-skipWaiting – wait for explicit SKIP_WAITING message from page.
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Cross-origin (Supabase *.supabase.co, etc.): network-only pass-through.
  // No respondWith() and no Cache Storage writes.
  if (url.origin !== self.location.origin) return;

  if (request.method !== 'GET') return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) (await caches.open(CACHE_NAME)).put('./', response.clone());
        return response;
      } catch {
        return (await caches.match('./', { ignoreVary: true })) || Response.error();
      }
    })());
    return;
  }

  if (/\.(?:js|css|svg|png|woff2|woff|ttf|webmanifest|json)$/.test(url.pathname)) {
    event.respondWith((async () => {
      // `ignoreVary` keeps cached module scripts usable even when the browser
      // adds different fetch headers for a reload.
      const cached = await caches.match(request, { ignoreVary: true });
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) (await caches.open(CACHE_NAME)).put(request, response.clone());
        return response;
      } catch {
        return Response.error();
      }
    })());
  }
});
