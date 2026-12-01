// Dà una sigla alla versione del sito e la scrive nell'app, nel service worker e in versione.json.
// La usa Netlify quando costruisce il sito:  node scripts/versione.mjs sito
// L'app confronta la sua sigla con versione.json: se sono diverse propone "Aggiorna".
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const cartella = process.argv[2] || 'sito';
const SEGNAPOSTO = '__VERSIONE__';
const impronta = createHash('sha1');
for (const f of ['index.html', 'app.js', 'stile.css', 'sw.js']) impronta.update(readFileSync(join(cartella, f)));
const v = impronta.digest('hex').slice(0, 10);
for (const f of ['app.js', 'sw.js']) {
  const percorso = join(cartella, f);
  const testo = readFileSync(percorso, 'utf8');
  if (!testo.includes(SEGNAPOSTO)) { console.log(`${f}: segnaposto non trovato, lo lascio com'è`); continue; }
  writeFileSync(percorso, testo.replaceAll(SEGNAPOSTO, v));
}
writeFileSync(join(cartella, 'versione.json'), JSON.stringify({ v }));
console.log(`versione ${v}`);
