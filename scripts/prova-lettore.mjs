// Prova il lettore su una cartella di bacheche salvate:
//   node scripts/prova-lettore.mjs archivio [cartella-uscita]
// Ogni sottocartella contiene index.html e pagine/*.htm.
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { componiEvento, leggiIndice, fileDellIndice } from '../lib/bacheca.js';

const radice = process.argv[2] || 'archivio';
const uscita = process.argv[3] || null;
let errori = 0;
const riga = (...a) => console.log(...a);

for (const cartella of readdirSync(radice, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
  const dir = join(radice, cartella);
  if (!existsSync(join(dir, 'index.html'))) continue;
  const indiceHtml = readFileSync(join(dir, 'index.html'), 'utf8');
  const suDisco = new Set(readdirSync(join(dir, 'pagine')));
  const lette = new Set();
  const ev = componiEvento(indiceHtml, (f) => { lette.add(f); return suDisco.has(f) ? readFileSync(join(dir, 'pagine', f), 'utf8') : null; });

  riga(`\n=== ${ev.evento.nome} — ${ev.evento.luogo}, ${ev.evento.dal}${ev.evento.al !== ev.evento.dal ? ' / ' + ev.evento.al : ''}`);
  riga(`    organizzatore: ${ev.evento.organizzatore} · aggiornato: ${ev.aggiornato} · giudice: ${ev.evento.giudiceArbitro}`);

  const inIndice = fileDellIndice(leggiIndice(indiceHtml));
  const nonLette = [...suDisco].filter((f) => !lette.has(f));
  riga(`    pagine: ${suDisco.size} su disco, ${inIndice.length} nell'indice, ${lette.size} lette` + (nonLette.length ? ` · NON collegate: ${nonLette.join(', ')}` : ''));

  // conteggi
  let righePartenza = 0, righeRisultati = 0, righeClassifica = 0, batterie = 0;
  const atleti = new Set(), societa = new Set(), esiti = {}, provv = {};
  const vista = (r) => { if (r.atleta) atleti.add(r.atleta + '|' + r.codiceSocieta); if (r.codiceSocieta != null) societa.add(r.codiceSocieta); };
  for (const g of ev.gare) {
    for (const t of g.turni) {
      for (const b of t.partenza || []) { righePartenza += b.righe.length; b.righe.forEach(vista); }
      for (const b of t.risultati || []) {
        batterie++; righeRisultati += b.righe.length; b.righe.forEach(vista);
        for (const r of b.righe) if (r.esito) esiti[r.esito] = (esiti[r.esito] || 0) + 1;
        for (const n of b.note) if (n.tipo === 'provvedimento') provv[n.provvedimento] = (provv[n.provvedimento] || 0) + 1;
      }
    }
    righeClassifica += (g.classifica || []).length;
  }
  riga(`    gare: ${ev.gare.length} · batterie con risultati: ${batterie} · righe: ${righePartenza} partenza, ${righeRisultati} risultati, ${righeClassifica} classifica`);
  riga(`    atleti: ${atleti.size} · società: ${societa.size} · società in classifica: ${ev.societa?.classifica.length ?? 0}`);
  riga(`    esiti: ${JSON.stringify(esiti)} · provvedimenti: ${JSON.stringify(provv)}`);

  // controllo 1: chi passa il turno = chi compare nell'ordine di partenza del turno dopo
  const q = { bacheca: [0, 0], calcolato: [0, 0], senza: 0 };
  const diversi = [];
  for (const g of ev.gare) for (let i = 0; i < g.turni.length - 1; i++) {
    const t = g.turni[i], dopo = g.turni[i + 1];
    if (!t.risultati || !dopo.partenza) continue;
    if (!t.qualificazione) { q.senza++; diversi.push(`${g.categoria} ${g.sesso} ${g.specialita} ${t.nome}: nessuna regola trovata`); continue; }
    const passati = new Set(t.risultati.flatMap((b) => b.righe).filter((r) => r.qualificato).map((r) => r.pettorale));
    const partenti = new Set(dopo.partenza.flatMap((b) => b.righe).map((r) => r.pettorale));
    const uguali = passati.size === partenti.size && [...passati].every((p) => partenti.has(p));
    q[t.qualificazione.metodo][uguali ? 0 : 1]++;
    if (!uguali) diversi.push(`${g.categoria} ${g.sesso} ${g.specialita} ${t.nome} (${t.qualificazione.metodo}): calcolati ${passati.size}, partenti ${partenti.size}, in più ${[...passati].filter((p) => !partenti.has(p)).join(',') || '-'}, mancanti ${[...partenti].filter((p) => !passati.has(p)).join(',') || '-'} · ${t.regola?.testo || ''}`);
  }
  riga(`    qualificati = partenti del turno dopo: segnati dalla bacheca ${q.bacheca[0]} ok / ${q.bacheca[1]} diversi · calcolati ${q.calcolato[0]} ok / ${q.calcolato[1]} diversi · senza regola ${q.senza}`);
  diversi.forEach((d) => riga('      - ' + d));

  // controllo 2: il primo della finale è il primo della classifica finale
  let okCl = 0; const koCl = [];
  for (const g of ev.gare) {
    const fin = g.turni[g.turni.length - 1];
    if (!g.classifica?.length || !fin?.risultati) continue;
    if (fin.risultati.length !== 1) continue;
    const primo = fin.risultati[0].righe.find((r) => r.pos === 1);
    const primoCl = g.classifica.find((r) => r.pos === 1);
    if (primo && primoCl && primo.pettorale === primoCl.pettorale) okCl++; else koCl.push(`${g.categoria} ${g.sesso} ${g.specialita}`);
  }
  riga(`    vincitore finale = primo in classifica: ${okCl} ok / ${koCl.length} diversi` + (koCl.length ? ' → ' + koCl.join('; ') : ''));

  // controllo 3: somma dei punti per categoria = totale società
  if (ev.societa) {
    const sbagli = ev.societa.classifica.filter((s) => Object.values(s.perCategoria).reduce((a, b) => a + b, 0) !== s.punti);
    riga(`    classifica società: somme per categoria ${sbagli.length ? sbagli.length + ' NON tornano' : 'tutte uguali al totale'}`);
    errori += sbagli.length;
  }

  riga(`    avvisi del lettore: ${ev.avvisi.length}`);
  ev.avvisi.slice(0, 25).forEach((a) => riga('      - ' + a));
  errori += ev.avvisi.length;

  if (uscita) { mkdirSync(uscita, { recursive: true }); writeFileSync(join(uscita, cartella + '.json'), JSON.stringify(ev)); }
}
riga(errori ? `\nDa sistemare: ${errori}` : '\nTutto letto senza avvisi.');
process.exit(errori ? 1 : 0);
