const CACHE_PREFIX = "pocket-quiz-shell-";
const CACHE_NAME = CACHE_PREFIX + "v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./favicon.svg",
  "./icons/app-icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];
const APP_SHELL_URLS = new Set(APP_SHELL.map((path) => new URL(path, self.location.href).href));
const INDEX_URL = new URL("./index.html", self.location.href).href;
const ROOT_URL = new URL("./", self.location.href).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    const network = fetch(request).then((response) => {
      const copy = response.ok ? response.clone() : null;
      return { response, copy };
    });

    event.waitUntil(
      network
        .then(({ copy }) =>
          copy
            ? caches.open(CACHE_NAME).then((cache) => {
                const rootCopy = copy.clone();
                return Promise.all([cache.put(INDEX_URL, copy), cache.put(ROOT_URL, rootCopy)]);
              })
            : undefined
        )
        .catch(() => undefined)
    );

    event.respondWith(
      network
        .then(({ response }) => response)
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(INDEX_URL)) || (await cache.match(ROOT_URL)) || Response.error();
        })
    );
    return;
  }

  if (!APP_SHELL_URLS.has(request.url)) return;

  const network = fetch(request).then((response) => {
    const copy = response.ok ? response.clone() : null;
    return { response, copy };
  });

  event.waitUntil(
    network
      .then(({ copy }) =>
        copy ? caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)) : undefined
      )
      .catch(() => undefined)
  );

  event.respondWith(
    caches.match(request).then((cached) => cached || network.then(({ response }) => response))
  );
});
