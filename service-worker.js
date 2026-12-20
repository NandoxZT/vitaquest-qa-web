const CACHE_NAME = "vitaquestqa-pwa-gh-v78";
const APP_SHELL = [
  "/vitaquest-qa-web/",
  "/vitaquest-qa-web/index.html",
  "/vitaquest-qa-web/styles.css",
  "/vitaquest-qa-web/js/store.js",
  "/vitaquest-qa-web/js/reconcile.js",
  "/vitaquest-qa-web/js/photos.js",
  "/vitaquest-qa-web/js/backup.js",
  "/vitaquest-qa-web/js/backup-transport.js",
  "/vitaquest-qa-web/js/calorie-planner.js",
  "/vitaquest-qa-web/js/companion.js",
  "/vitaquest-qa-web/js/workout.js",
  "/vitaquest-qa-web/js/routine-progress.js",
  "/vitaquest-qa-web/js/vendor/supabase-2.120.0.js",
  "/vitaquest-qa-web/js/pilot.js",
  "/vitaquest-qa-web/js/supabase-client.js",
  "/vitaquest-qa-web/js/leaderboard.js",
  "/vitaquest-qa-web/js/intent-model.js",
  "/vitaquest-qa-web/js/insights.js",
  "/vitaquest-qa-web/js/identity.js",
  "/vitaquest-qa-web/icons/favicon.png",
  "/vitaquest-qa-web/icons/valley.webp",
  "/vitaquest-qa-web/icons/favicon-16.png",
  "/vitaquest-qa-web/icons/favicon-32.png",
  "/vitaquest-qa-web/js/updates.js",
  "/vitaquest-qa-web/js/app.js",
  "/vitaquest-qa-web/js/pwa.js",
  "/vitaquest-qa-web/manifest.webmanifest",
  "/vitaquest-qa-web/icons/icon-192.png",
  "/vitaquest-qa-web/icons/icon-512.png",
  "/vitaquest-qa-web/icons/icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((key) => key.startsWith("vitaquestqa-pwa-gh-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  // Never persist arbitrary responses, callback URLs or account-specific pages.
  const url = new URL(request.url);
  if (!APP_SHELL.includes(url.pathname)) return;
  const shell = request.mode === "navigate" ? "/vitaquest-qa-web/index.html" : url.pathname;
  if (url.search && request.mode !== "navigate") return;
  event.respondWith(caches.open(CACHE_NAME).then(async cache =>
    (await cache.match(shell)) || fetch(request)
  ));
});
