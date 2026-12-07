// Bump this version every time you change a file, so phones pick up the update.
// (Also bump the ?v=... numbers in index.html.)
const CACHE = "timelog-v9";

const FILES = [
  "./",
  "index.html",
  "style.css",
  "js/data.js",
  "js/nav.js",
  "js/today.js",
  "js/entries.js",
  "js/overview.js",
  "js/settings.js",
  "js/main.js",
  "manifest.json",
  "icons/icon-192.png",
  "icons/icon-512.png"
];

// Save all app files when the service worker is installed
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE).then(cache =>
      cache.addAll(FILES.map(f => new Request(f, { cache: "reload" })))
    )
  );
  self.skipWaiting();
});

// Delete old caches when a new version takes over
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Always ask GitHub for the newest file first (skipping the browser's
// 10-minute memory). Only when offline, use the saved copy.
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;

  event.respondWith(
    fetch(req.url, { cache: "no-cache" })
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy));
        }
        return response;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
