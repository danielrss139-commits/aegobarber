/* Service worker (painel e página do cliente)
   Rede primeiro (sempre a versão mais nova), cache como reserva offline.
   SÓ guarda os arquivos do próprio site listados em SHELL. Nunca intercepta
   nem guarda Firestore, Auth, SDK do Firebase (gstatic) ou qualquer outro domínio.
   Ao mudar arquivos do site, aumente o número em CACHE para os celulares pegarem a versão nova. */
var CACHE = 'bt-shell-v814';
var SHELL = [
  './', 'index.html', 'agendar.html', 'painel.html', 'conta.html', 'conta.js', 'contas.js', 'contas.css', 'style.css', 'manifest.json', 'manifest-cliente.json', 'db-api.js', 'extras.js', 'push.js', 'img/aego-escudo.png',
  'aego-pro.css', 'icones.js', 'produto3d.js', 'painel-pro.js', 'loja-produtos.js', 'barbearia.js', 'barbearia.css', 'painel-menu.js', 'painel-menu.css', 'equipe.js',
  'loja.config.js', 'boot.js', 'entrada.js', 'anima.js', 'anima.css', 'movimento.js', 'comum.js', 'db-firebase.js', 'db-demo.js', 'firebase-config.js', 'agendar.js', 'trilha.js', 'avaliacoes.js', 'saudacao.js', 'painel.js',
  'fonts/hanken-grotesk.woff2',
  'fonts/cormorant-italic.woff2', 'img/capa.webp', 'img/capa-1600.webp', 'img/final.webp', 'img/final-cinza.webp', 'tema-cinza.css', 'efeitos.js', 'efeitos.css',
  'icons/icon-192.png', 'icons/aego-any-192.png', 'icons/aego-any-512.png', 'icons/aego-maskable-192.png', 'icons/aego-maskable-512.png', 'icons/aego-fav-32.png', 'icons/aego-apple-180.png'
];
// v53: sem repetidos (cache.addAll falha inteiro com URL repetida e o SW nunca instalava)
SHELL = SHELL.filter(function (f, i) { return SHELL.indexOf(f) === i; });
// caminhos absolutos permitidos (escopo do SW + arquivo)
var PERMITIDOS = {};
SHELL.forEach(function (f) { PERMITIDOS[new URL(f, self.registration.scope).pathname] = 1; });

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  // outro domínio (Firestore, Auth, gstatic...) ou arquivo fora da lista: deixa o navegador cuidar, sem cache
  if (url.origin !== self.location.origin || !PERMITIDOS[url.pathname]) return;
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') { var copia = res.clone(); caches.open(CACHE).then(function (c) { c.put(url.pathname, copia); }); }
      return res;
    }).catch(function () {
      return caches.match(url.pathname).then(function (r) {
        return r || (req.mode === 'navigate' ? caches.match(new URL('painel.html', self.registration.scope).pathname) : Response.error());
      });
    })
  );
});

// Web Push: o servidor manda { title, body, url, tag } cifrado (server/push.js)
self.addEventListener('push', function (e) {
  var m = {};
  try { m = e.data ? e.data.json() : {}; } catch (er) { m = { body: e.data ? e.data.text() : '' }; }
  var titulo = String(m.title || 'AEGO Barber').slice(0, 80);
  e.waitUntil(self.registration.showNotification(titulo, {
    body: String(m.body || '').slice(0, 240), icon: 'icons/aego-maskable-192.png?v=54', badge: 'icons/aego-any-192.png?v=54',
    tag: m.tag ? String(m.tag).slice(0, 64) : undefined, renotify: !!m.tag, data: { url: m.url || '' }
  }));
});

// toque na notificação: foca a página certa (painel ou horário/conta) ou abre uma nova (só URLs do próprio site)
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var alvo;
  try { alvo = new URL((e.notification.data && e.notification.data.url) || 'painel.html', self.registration.scope); } catch (er) { alvo = null; }
  if (!alvo || alvo.origin !== self.location.origin) alvo = new URL('./', self.registration.scope);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (lista) {
    for (var i = 0; i < lista.length; i++) {
      var u = new URL(lista[i].url);
      if (u.origin === alvo.origin && u.pathname === alvo.pathname && 'focus' in lista[i]) return lista[i].focus();
    }
    return self.clients.openWindow ? self.clients.openWindow(alvo.href) : null;
  }));
});
