/* Service worker do CRM CNA (PWA, 16/12/2026). Vale para as tres unidades.
   Regras:
   1. Tela (index.html): REDE PRIMEIRO, sempre revalidando. O cache so entra
      quando a rede falha (sem internet). Online, ninguem roda codigo velho.
   2. Supabase, Edge Functions, Evolution e qualquer outro dominio: o SW nao
      toca. Nenhum dado de lead, aluno ou conversa e' guardado aqui.
   3. Fontes (Google Fonts), icones e manifest: cache com revalidacao em
      segundo plano, para a casca abrir bonita sem internet.
   4. So a raiz e o index.html sao atendidos. /clube/ e outros caminhos passam
      direto para a rede.
   5. Notificacoes push (17/12/2026): mostra com o som do sistema, avisa a aba
      aberta (o APP toca o bipe proprio) e, no clique, foca a janela do APP ou
      abre no lugar certo (?notif=<id>&u=<unidade>). O conteudo vem cifrado da
      Edge Function crm-notificacoes-enviar; nada e' guardado aqui.
   Ao mudar a lista de arquivos, suba VERSAO para limpar o cache antigo. */
const VERSAO = 'crm-pwa-v1';
const CASCA = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/favicon-32.png'];
const FONTES = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSAO)
      .then(function (c) { return c.addAll(CASCA.map(function (u) { return new Request(u, { cache: 'reload' }); })); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== VERSAO; }).map(function (k) { return caches.delete(k); })); })
      .then(function () { return self.clients.claim(); })
  );
});

function ehTela(url) {
  return url.origin === self.location.origin && (url.pathname === '/' || url.pathname === '/index.html');
}

async function telaRedePrimeiro(req) {
  const c = await caches.open(VERSAO);
  try {
    const r = await fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }));
    if (r && r.ok) c.put('/', r.clone());
    return r;
  } catch (err) {
    const salvo = await c.match('/');
    if (salvo) return salvo;
    throw err;
  }
}

async function cacheRevalidando(req) {
  const c = await caches.open(VERSAO);
  const salvo = await c.match(req);
  const rede = fetch(req).then(function (r) {
    if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone());
    return r;
  }).catch(function () { return null; });
  if (salvo) return salvo;
  const r = await rede;
  return r || Response.error();
}

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') {
    if (ehTela(url)) e.respondWith(telaRedePrimeiro(req));
    return;
  }
  if (FONTES.test(req.url)) { e.respondWith(cacheRevalidando(req)); return; }
  if (url.origin === self.location.origin && CASCA.indexOf(url.pathname) > 0) {
    e.respondWith(cacheRevalidando(req));
  }
});

/* O front manda 'pular' quando o usuario aceita a versao nova. */
self.addEventListener('message', function (e) {
  if (e.data === 'pular') self.skipWaiting();
});

/* ===== Notificacoes push (17/12/2026) ===== */
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { titulo: 'APP CNA', corpo: e.data ? e.data.text() : '' }; }
  e.waitUntil((async function () {
    var cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    cs.forEach(function (c) { c.postMessage({ tipo: 'crm-push', dados: d }); });
    await self.registration.showNotification(d.titulo || 'APP CNA', {
      body: d.corpo || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/favicon-32.png',
      tag: d.tag || d.id || 'crm',
      renotify: true,
      requireInteraction: !!d.critico,
      silent: false,
      vibrate: [120, 70, 120],
      timestamp: Date.now(),
      data: { url: d.url || '/', id: d.id || null }
    });
  })());
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/';
  /* O push traz URL absoluta de crm.cnataquara.com.br; o APP também roda em
     app.<dominio da unidade>. Abre sempre no próprio endereço do APP (sessão é por origem). */
  try { var nu = new URL(url, self.location.origin); url = self.location.origin + nu.pathname + nu.search + nu.hash; } catch (_) { url = '/'; }
  e.waitUntil((async function () {
    var cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
        await c.focus();
        c.postMessage({ tipo: 'crm-notif-click', url: url });
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
