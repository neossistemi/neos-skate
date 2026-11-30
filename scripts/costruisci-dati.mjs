// Costruisce i dati dell'archivio che l'app legge, partendo dalle bacheche salvate nel progetto:
//   node scripts/costruisci-dati.mjs archivio sito/dati
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { componiEvento } from '../lib/bacheca.js';
import { idEvento, prepara, unisciAtleti, unisciEventi } from '../lib/dati.js';
import { CALENDARIO } from '../lib/calendario.js';

const radice = process.argv[2] || 'archivio';
const uscita = process.argv[3] || 'sito/dati';
mkdirSync(uscita, { recursive: true });
for (const f of readdirSync(uscita)) if (/^(evento|gara)-.*\.json$/.test(f)) rmSync(join(uscita, f));     // si rifanno tutti

let eventi = [], atleti = [];
for (const cartella of readdirSync(radice, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
  const dir = join(radice, cartella);
  if (!existsSync(join(dir, 'index.html'))) continue;
  const pagine = new Set(readdirSync(join(dir, 'pagine')));
  const ev = componiEvento(readFileSync(join(dir, 'index.html'), 'utf8'), (f) => (pagine.has(f) ? readFileSync(join(dir, 'pagine', f), 'utf8') : null));
  const id = idEvento(ev.evento, cartella.split('_').pop());      // la cartella finisce col nome della bacheca
  const p = prepara(ev, id);
  writeFileSync(join(uscita, `evento-${id}.json`), JSON.stringify(p.indice));
  for (const [chiave, gara] of Object.entries(p.gare)) writeFileSync(join(uscita, `gara-${id}-${chiave}.json`), JSON.stringify(gara));
  eventi = unisciEventi(eventi, p.riepilogo);
  atleti = unisciAtleti(atleti, id, p.atleti);
  console.log(id, '·', p.riepilogo.gare, 'gare ·', p.riepilogo.atleti, 'atleti');
}
writeFileSync(join(uscita, 'eventi.json'), JSON.stringify(eventi, null, 1));
writeFileSync(join(uscita, 'calendario.json'), '[\n' + CALENDARIO.map((c) => JSON.stringify(c)).join(',\n') + '\n]\n');
writeFileSync(join(uscita, 'atleti.json'), '[\n' + atleti.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n');
console.log(eventi.length, 'gare ·', atleti.length, 'atleti');
