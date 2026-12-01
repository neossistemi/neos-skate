// Tiene sul telefono l'app e gli ultimi dati visti.
// Regola unica: prima si prova la rete; se non risponde in fretta e c'è una copia salvata, si mostra quella.
const NOME = 'neos-skate-__VERSIONE__';   // la sigla la scrive scripts/versione.mjs quando Netlify costruisce il sito
const GUSCIO = ['./', 'index.html', 'app.js', 'stile.css', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'caratteri/inter.woff2', 'caratteri/space-grotesk.woff2'];

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(NOME).then((c) => c.addAll(GUSCIO)).catch(() => {})); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('neos-skate-') && k !== NOME).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

async function reteOCopia(e, attesaMs) {
  const deposito = await caches.open(NOME);
  const copia = await deposito.match(e.request);
  const rete = fetch(e.request).then((r) => { if (r.ok) deposito.put(e.request, r.clone()); return r; });
  if (!copia) return rete;                                   // mai vista prima: bisogna aspettare la rete
  e.waitUntil(rete.catch(() => {}));                         // comunque la copia si rinnova, anche se arriva tardi
  const prima = await Promise.race([rete.catch(() => null), new Promise((ok) => setTimeout(() => ok(null), attesaMs))]);
  if (prima) return prima;
  const headers = new Headers(copia.headers);
  headers.set('x-neos-copia', '1');                          // l'app lo legge e avvisa che i dati sono quelli salvati
  return new Response(await copia.blob(), { status: copia.status, statusText: copia.statusText, headers });
}

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  if (u.pathname.startsWith('/.netlify/') || u.pathname.startsWith('/api/grezzo/')) return;
  const dati = u.pathname.startsWith('/api/') || u.pathname.startsWith('/dati/');
  e.respondWith(reteOCopia(e, dati ? 3000 : 2000));
});
