/* AEGO · painel do dono: app instalado. Rede primeiro; sem internet abre a última cópia. /api nunca passa pelo cache. */
const V = 'dono-v1';
const SHELL = ['/dono/', '/dono/dono.css?v=61', '/dono/glass.css?v=61', '/dono/dono.js?v=61', '/precos.js?v=59', '/dono/fundo.webp', '/dono/escudo.svg', '/dono/icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(r).then((n) => { if (n.ok && n.type === 'basic') { const cp = n.clone(); caches.open(V).then((c) => c.put(r, cp)); } return n; })
    .catch(() => caches.match(r, { ignoreSearch: r.mode === 'navigate' }).then((m) => m || caches.match('/dono/'))));
});
