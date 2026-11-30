// Tiene in tasca il guscio dell'app: prima la rete, poi la copia salvata se manca la connessione.
const NOME = 'neos-skate-v3';
const GUSCIO = ['./', 'index.html', 'app.js', 'stile.css', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(NOME).then((c) => c.addAll(GUSCIO)).catch(() => {})); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('neos-skate-') && k !== NOME).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/.netlify/')) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copia = r.clone(); caches.open(NOME).then((c) => c.put(e.request, copia)); } return r; }).catch(() => caches.match(e.request)));
});
