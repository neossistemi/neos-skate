// Dai dati letti dalla bacheca ai file che l'app mostra.
import { createHash } from 'node:crypto';

export const FORMATO = 2;        // cambia quando cambia la forma dei file: i dati salvati vengono rifatti da soli
export const impronta = (o) => createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 10);
// Usato sia dallo script che costruisce l'archivio statico, sia dalla funzione che aggiorna in diretta.

export const slug = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const chiaveAtleta = (nome, codice) => `${slug(nome)}-${codice ?? 0}`;

// La stagione sportiva va da ottobre a settembre: novembre 2026 -> "2026/27"
export function stagione(iso) {
  const [a, m] = String(iso).split('-').map(Number);
  const inizio = m >= 10 ? a : a - 1;
  return `${inizio}/${String(inizio + 1).slice(2)}`;
}

// Identificativo stabile di una gara: data, luogo e bacheca da cui arriva
export const idEvento = (evento, bacheca) => [evento.dal, slug(evento.luogo), slug(bacheca)].filter(Boolean).join('-');

// toglie i campi vuoti per alleggerire i file
export function snellisci(v) {
  if (Array.isArray(v)) return v.map(snellisci);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === null || x === false || x === '' || (Array.isArray(x) && !x.length)) continue;
      if (k === 'evidenziato' || k === 'tempo') continue;           // "ms" basta per i tempi
      if (k === 'grezzo' && !v.esito) continue;                      // il testo originale serve solo per gli esiti
      o[k] = snellisci(x);
    }
    return o;
  }
  return v;
}

// Da un evento composto dal lettore:
// - riepilogo: la riga per l'elenco delle gare
// - indice: file leggero con l'elenco delle specialità, i vincitori e la classifica società
// - gare: un file piccolo per ogni specialità, con batterie, turni e classifica
// - atleti: righe per la ricerca, con le specialità a cui ognuno ha partecipato
// Così il telefono scarica solo quello che sta guardando.
export function prepara(ev, id) {
  const atleti = new Map();
  const societa = new Set();
  const usate = new Set();
  const gare = {};
  const elenco = [];
  for (const g of ev.gare) {
    let chiave = String(g.numero ?? slug(String(g.fileClassifica || `${g.categoria}-${g.sesso}-${g.specialita}`).replace(/\.html?$/i, '')));
    while (usate.has(chiave)) chiave += 'b';
    usate.add(chiave);
    const vedi = (r) => {
      if (r.codiceSocieta != null) societa.add(r.codiceSocieta);
      if (!r.atleta) return;
      const k = chiaveAtleta(r.atleta, r.codiceSocieta);
      r.k = k;
      if (!atleti.has(k)) atleti.set(k, { k, nome: r.atleta, societa: r.societa, codice: r.codiceSocieta, provincia: r.provincia || null, categorie: new Set(), gare: new Set() });
      const a = atleti.get(k);
      if (r.provincia && !a.provincia) a.provincia = r.provincia;
      if (g.categoria && g.sesso) a.categorie.add(`${g.categoria} ${g.sesso}`);
      a.gare.add(chiave);
    };
    for (const t of g.turni) for (const b of [...(t.partenza || []), ...(t.risultati || [])]) b.righe.forEach(vedi);
    (g.classifica || []).forEach(vedi);

    const completa = snellisci({ chiave, ...g });
    gare[chiave] = completa;
    const primo = (g.classifica || []).find((r) => r.pos === 1);
    elenco.push(snellisci({
      chiave, numero: g.numero, categoria: g.categoria, sesso: g.sesso, specialita: g.specialita,
      turni: g.turni.map((t) => ({ n: t.n, nome: t.nome, partenza: Boolean(t.partenza), risultati: Boolean(t.risultati), filePartenza: t.filePartenza, fileRisultati: t.fileRisultati })),
      fileClassifica: g.fileClassifica, classificati: (g.classifica || []).filter((r) => r.pos != null).length,
      primo: primo ? { atleta: primo.atleta, societa: primo.societa, ms: primo.ms, valore: primo.valore, k: primo.k } : null,
      v: impronta(completa),
    }));
  }
  const riepilogo = {
    id, formato: FORMATO, nome: ev.evento.nome, luogo: ev.evento.luogo, dal: ev.evento.dal, al: ev.evento.al, stagione: stagione(ev.evento.dal),
    organizzatore: ev.evento.organizzatore, aggiornato: ev.aggiornato, gare: ev.gare.length, atleti: atleti.size, societa: societa.size, dettaglio: 'completo',
  };
  const indice = { ...snellisci({ id, formato: FORMATO, evento: ev.evento, aggiornato: ev.aggiornato, programma: ev.programma, recenti: ev.recenti, societa: ev.societa }), gare: elenco };
  return {
    riepilogo, indice, gare,
    atleti: [...atleti.values()].map((a) => [a.k, a.nome, a.societa, a.codice, a.provincia, [...a.categorie].join(', '), [...a.gare]]),
    avvisi: ev.avvisi || [],
  };
}

// Aggiorna l'elenco generale degli atleti con quelli di una gara.
// Ogni riga: [chiave, nome, società, codice, provincia, categorie, { idEvento: [specialità] }]
export function unisciAtleti(elenco, id, dellaGara) {
  const mappa = new Map();
  for (const r of elenco || []) {
    const gare = r[6] && !Array.isArray(r[6]) ? { ...r[6] } : {};       // le righe del vecchio formato si rifanno da capo
    delete gare[id];
    mappa.set(r[0], [r[0], r[1], r[2], r[3], r[4], r[5], gare]);
  }
  for (const [k, nome, soc, codice, prov, cat, chiavi] of dellaGara) {
    const v = mappa.get(k);
    if (v) { v[6][id] = chiavi; v[5] = [...new Set(`${v[5]}, ${cat}`.split(', ').filter(Boolean))].join(', '); if (!v[4]) v[4] = prov; }
    else mappa.set(k, [k, nome, soc, codice, prov, cat, { [id]: chiavi }]);
  }
  return [...mappa.values()].filter((r) => Object.keys(r[6]).length).sort((a, b) => a[1].localeCompare(b[1]));
}

export function unisciEventi(elenco, riepilogo) {
  const altri = (elenco || []).filter((e) => e.id !== riepilogo.id);
  return [...altri, riepilogo].sort((a, b) => (a.dal < b.dal ? 1 : a.dal > b.dal ? -1 : 0));
}
