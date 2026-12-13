/* Milano Mostre — installabile. Pagine e dati prima dalla rete (così le mostre sono sempre quelle di oggi),
   file firmati (?v=…) e font dalla copia. Niente cache per le mappe e le immagini. Si rigenera con genera.py:
   la VERSIONE cambia quando cambiano stile.css o app.js. */
const VERSIONE = "ms-__VERSIONE__";
const STATICI = ["/font/noto-sans-400.woff2", "/font/noto-sans-700.woff2", "/font/noto-serif-display-400.woff2", "/font/noto-serif-display-400i.woff2", "/font/noto-serif-display-700.woff2"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSIONE).then((c) => c.addAll(STATICI)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== VERSIONE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.endsWith(".pmtiles") || u.pathname.startsWith("/media/") || u.pathname.startsWith("/mappa/")) return;
  const firmato = u.search.startsWith("?v=") || u.pathname.startsWith("/font/");
  if (firmato) {
    e.respondWith(caches.open(VERSIONE).then(async (c) => (await c.match(r)) || fetch(r).then((x) => { if (x.ok) c.put(r, x.clone()); return x; })));
    return;
  }
  e.respondWith(fetch(r).then((x) => x).catch(() => caches.match(r).then((x) => x || caches.match("/"))));
});
