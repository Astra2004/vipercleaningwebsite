const CACHE_NAME = "viper-cleaning-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./app.html",
  "./styles.css",
  "./site.js",
  "./business-app.js",
  "./manifest.webmanifest",
  "./assets/favicon.svg",
  "./assets/viper-logo.svg",
  "./assets/viper-hero.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).catch(() => caches.match("./index.html")))
  );
});
