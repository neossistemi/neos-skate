// Dai dati letti dalla bacheca ai file che l'app mostra.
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

// Da un evento composto dal lettore: riepilogo per l'elenco gare, file completo e atleti per la ricerca.
export function prepara(ev, id) {
  const atleti = new Map();
  const societa = new Set();
  const vedi = (r, g) => {
    if (r.codiceSocieta != null) societa.add(r.codiceSocieta);
    if (!r.atleta) return;
    const k = chiaveAtleta(r.atleta, r.codiceSocieta);
    r.k = k;
    if (!atleti.has(k)) atleti.set(k, { k, nome: r.atleta, societa: r.societa, codice: r.codiceSocieta, provincia: r.provincia || null, categorie: new Set() });
    const a = atleti.get(k);
    if (r.provincia && !a.provincia) a.provincia = r.provincia;
    if (g.categoria && g.sesso) a.categorie.add(`${g.categoria} ${g.sesso}`);
  };
  for (const g of ev.gare) {
    for (const t of g.turni) for (const b of [...(t.partenza || []), ...(t.risultati || [])]) b.righe.forEach((r) => vedi(r, g));
    (g.classifica || []).forEach((r) => vedi(r, g));
  }
  const riepilogo = {
    id, nome: ev.evento.nome, luogo: ev.evento.luogo, dal: ev.evento.dal, al: ev.evento.al, stagione: stagione(ev.evento.dal),
    organizzatore: ev.evento.organizzatore, aggiornato: ev.aggiornato, gare: ev.gare.length, atleti: atleti.size, societa: societa.size, dettaglio: 'completo',
  };
  const { avvisi, indirizzo, ...resto } = ev;
  return {
    riepilogo,
    completo: snellisci({ id, ...resto }),
    atleti: [...atleti.values()].map((a) => [a.k, a.nome, a.societa, a.codice, a.provincia, [...a.categorie].join(', ')]),
    avvisi: avvisi || [],
  };
}

// Aggiorna l'elenco generale degli atleti con quelli di una gara.
// Ogni riga: [chiave, nome, società, codice, provincia, categorie, [id delle gare]]
export function unisciAtleti(elenco, id, dellaGara) {
  const mappa = new Map();
  for (const r of elenco || []) {
    const gare = (r[6] || []).filter((x) => x !== id);
    mappa.set(r[0], [r[0], r[1], r[2], r[3], r[4], r[5], gare]);
  }
  for (const [k, nome, soc, codice, prov, cat] of dellaGara) {
    const v = mappa.get(k);
    if (v) { v[6].push(id); v[5] = [...new Set(`${v[5]}, ${cat}`.split(', ').filter(Boolean))].join(', '); if (!v[4]) v[4] = prov; }
    else mappa.set(k, [k, nome, soc, codice, prov, cat, [id]]);
  }
  return [...mappa.values()].filter((r) => r[6].length).sort((a, b) => a[1].localeCompare(b[1]));
}

export function unisciEventi(elenco, riepilogo) {
  const altri = (elenco || []).filter((e) => e.id !== riepilogo.id);
  return [...altri, riepilogo].sort((a, b) => (a.dal < b.dal ? 1 : a.dal > b.dal ? -1 : 0));
}
