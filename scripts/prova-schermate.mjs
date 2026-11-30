// Disegna ogni schermata senza browser e controlla che non escano valori vuoti o errori.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const rotte = process.argv.slice(2);
// Con VIVO=1 finge anche i dati in diretta: una gara nuova ancora in lettura e lo stato dei controlli.
const VIVO = process.env.VIVO === '1';
const finti = () => { const ev = JSON.parse(readFileSync(resolve('sito/dati/evento-2026-11-28-pescara-408378.json'), 'utf8')); ev.id = '2026-12-08-imola-173602'; const g1 = JSON.parse(readFileSync(resolve('sito/dati/gara-2026-11-28-pescara-408378-1.json'), 'utf8')); return { ['api/gara/' + ev.id + '/1']: g1, 'api/eventi': [{ formato: 2, id: ev.id, nome: 'GARA DI PROVA IN LETTURA', luogo: 'IMOLA', dal: '2026-12-08', al: '2026-12-08', stagione: '2026/27', aggiornato: '2026-12-08T10:15', gare: 30, atleti: 100, societa: 12, dettaglio: 'completo', pagineDaLeggere: 42 }], ['api/evento/' + ev.id]: ev, 'api/stato': { ritmo: { modo: 'riposo', ogniMinuti: 240, prossimoControllo: '2026-11-30T19:43:05.000Z' }, ultimoGiro: { quando: new Date().toISOString() } } }; };
let n = 0, guasti = 0;
for (const rotta of rotte) {
  const el = { innerHTML: '', hidden: false, focus() {}, classList: { toggle() {} }, dataset: {}, querySelector: () => null, querySelectorAll: () => [] };
  globalThis.matchMedia = () => ({ matches: true });
  const esiti = { innerHTML: '', hidden: false };
  const controllo = { textContent: '', isConnected: true };
  globalThis.document = { getElementById: (id) => (id === 'app' ? el : id === 'esiti' ? esiti : id === 'controllo' && el.innerHTML.includes('id="controllo"') ? controllo : null), querySelectorAll: () => [], addEventListener() {} };
  globalThis.window = { addEventListener() {}, scrollTo() {} };
  globalThis.location = { hash: '#/' + rotta };
  globalThis.history = { replaceState() {} };
  const vivi = VIVO ? finti() : {};
  globalThis.fetch = async (u) => { if (u.startsWith('api/')) return u in vivi ? { ok: true, status: 200, headers: { get: () => null }, json: async () => vivi[u] } : { ok: false, status: 404, headers: { get: () => null } }; try { const t = readFileSync(resolve('sito', u), 'utf8'); return { ok: true, status: 200, headers: { get: () => null }, json: async () => JSON.parse(t) }; } catch { return { ok: false, status: 404, headers: { get: () => null } }; } };
  await import(pathToFileURL(resolve('sito/app.js')).href + '?n=' + n++);
  await new Promise((r) => setTimeout(r, 150));
  const html = el.innerHTML;
  const testo = html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const brutti = (html.match(/undefined|NaN|\[object|>null<|Non riesco/g) || []);
  if (brutti.length || !testo) guasti++;
  if (VIVO) console.log(`   [controllo] ${controllo.textContent}`);
  console.log(`\n#/${rotta}  (${html.length} caratteri)${brutti.length ? '  ATTENZIONE: ' + [...new Set(brutti)].join(', ') : ''}\n  ${testo.slice(0, 420)}`);
}
console.log(guasti ? `\nSchermate con problemi: ${guasti}` : '\nTutte le schermate disegnate senza problemi.');
process.exit(guasti ? 1 : 0);
