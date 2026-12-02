/* Hors connexion : l'appli est gardée en cache, les recettes sont rechargées dès qu'il y a du réseau. */
const VERSION = "recettes-v2";
const SHELL = ["./", "index.html", "styles.css", "format.js", "ajout.js", "app.js", "recettes.json", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.endsWith("recettes.json")) {
    // Réseau d'abord, mais pas plus de 4 secondes : avec un réseau faible, le cache prend le relais.
    const reseau = fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return r;
    });
    const delai = new Promise((_, non) => setTimeout(() => non(new Error("délai")), 4000));
    e.respondWith(Promise.race([reseau, delai]).catch(async () =>
      (await caches.match(e.request, { ignoreSearch: true })) || reseau));
    return;
  }
  // Le reste : cache d'abord, mise à jour en arrière-plan.
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => {
    const net = fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => hit);
    return hit || net;
  }));
});
