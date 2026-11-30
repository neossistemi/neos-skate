// Copia nel progetto le pagine originali delle gare lette in diretta, così non restano solo su Netlify.
//   node scripts/salva-archivio.mjs https://neos-skate.netlify.app [archivio]
// Lo lancia ogni notte GitHub (vedi .github/workflows/archivio.yml); si può lanciare anche a mano.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const sito = (process.argv[2] || 'https://neos-skate.netlify.app').replace(/\/$/, '');
const radice = process.argv[3] || 'archivio';
const scarica = async (percorso) => {
  const r = await fetch(sito + percorso, { headers: { 'User-Agent': 'NeosSkate-archivio' } });
  if (!r.ok) throw new Error(`${percorso}: risposta ${r.status}`);
  return r.json();
};

const eventi = await scarica('/api/eventi');
let salvate = 0;
for (const e of eventi) {
  const m = String(e.id).match(/^(\d{4}-\d{2}-\d{2})-(.+)-([a-z0-9]+)$/);
  if (!m) { console.log('salto', e.id, '(identificativo inatteso)'); continue; }
  if (e.pagineDaLeggere > 0) { console.log('salto', e.id, '(lettura ancora in corso)'); continue; }
  const dir = join(radice, `${m[1]}_${m[2]}_${m[3]}`);
  const segno = join(dir, 'aggiornato.txt');
  if (existsSync(segno) && readFileSync(segno, 'utf8').trim() === String(e.aggiornato)) { console.log('già in archivio', e.id); continue; }

  mkdirSync(join(dir, 'pagine'), { recursive: true });
  let da = 0, totale = Infinity, scritte = 0;
  while (da < totale) {
    const g = await scarica(`/api/grezzo/${e.id}?da=${da}&n=80`);
    if (da === 0 && g.indice) writeFileSync(join(dir, 'index.html'), g.indice);
    totale = g.file.length;
    for (const [nome, html] of Object.entries(g.pagine)) {
      if (!/^[\w.-]+\.html?$/i.test(nome) || nome.includes('..')) continue;
      writeFileSync(join(dir, 'pagine', nome), html); scritte++;
    }
    da += 80;
  }
  writeFileSync(segno, String(e.aggiornato) + '\n');
  console.log('salvata', e.id, '·', scritte, 'pagine');
  salvate++;
}
console.log(salvate ? `Gare salvate: ${salvate}` : 'Niente di nuovo da salvare.');
