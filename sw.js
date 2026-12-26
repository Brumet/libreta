// Service worker: la app abre sin internet.
const VERSION = 'libreta-v3';
// Funciona igual en la raíz (/) o en una subcarpeta (/libreta/)
const BASE = new URL(self.registration.scope).pathname;
const CORE = [BASE, BASE + 'manifest.webmanifest', BASE + 'icons/icon-192.png', BASE + 'icons/icon-512.png'];

// Guarda la página y todos los archivos que ella carga, para abrir sin internet desde la primera vez
async function precache() {
  const c = await caches.open(VERSION);
  await c.addAll(CORE);
  const html = await (await fetch(BASE, { cache: 'no-store' })).text();
  const assets = [...new Set([...html.matchAll(/(?:src|href)="([^"]*\/_next\/static\/[^"]+)"/g)].map((m) => m[1]))];
  await Promise.all(assets.map((a) => c.add(a).catch(() => {})));
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Supabase y fuentes externas van directo

  // Páginas: primero la red, si no hay internet la copia guardada
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(BASE, copy)); return res; })
        .catch(() => caches.match(BASE)),
    );
    return;
  }
  // Archivos estáticos (con hash): primero la copia guardada
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});

// Avisos push: la otra persona pagó algo, transfirió, etc.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'La libreta', {
    body: d.body || '', tag: d.tag, icon: BASE + 'icons/icon-192.png', badge: BASE + 'icons/icon-192.png', data: { url: d.url || '#quincena' },
  }));
});

// Al tocar un aviso, abrir la app (en Recordatorios o donde diga el aviso)
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const hash = (e.notification.data && e.notification.data.url) || '#recordatorios';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ('focus' in c) { c.navigate(BASE + hash); return c.focus(); } }
      return self.clients.openWindow(BASE + hash);
    }),
  );
});
