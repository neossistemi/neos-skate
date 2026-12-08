// Neos Skate – risultati del pattinaggio corsa. Nessuna libreria: solo il browser.
const DATI = 'dati/';
const app = document.getElementById('app');

// ---------- dati ----------
const memoria = new Map();
let daCopia = false;       // vero quando la rete non risponde e il telefono mostra gli ultimi dati salvati
async function prendi(url) {
  const r = await fetch(url);
  if (r.headers?.get('x-neos-copia')) daCopia = true; else if (r.ok) daCopia = false;
  return r;
}
// Archivio del progetto: non cambia finché l'app non viene ripubblicata.
function carica(file) {
  if (!memoria.has(file)) {
    memoria.set(file, prendi(DATI + file).then((r) => {
      if (!r.ok) throw new Error(`${file}: risposta ${r.status}`);
      return r.json();
    }).catch((e) => { memoria.delete(file); throw e; }));
  }
  return memoria.get(file);
}
// Dati vivi: quelli che la funzione di aggiornamento salva durante le gare. Se non ci sono (anteprima, rete assente) resta l'archivio.
const vivi = new Map();
function vivo(percorso, durataMs = 15000) {
  const c = vivi.get(percorso);
  if (c && Date.now() - c.t < durataMs) return c.p;
  const p = prendi('api/' + percorso).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  vivi.set(percorso, { t: Date.now(), p });
  return p;
}
async function eventi() {
  const [archivio, live] = await Promise.all([carica('eventi.json').catch(() => []), vivo('eventi')]);
  const tutti = new Map(archivio.map((e) => [e.id, e]));
  for (const e of Array.isArray(live) ? live : []) {
    if (e.formato !== 2) continue;                                // dati salvati in una forma vecchia: si aspetta che vengano rifatti
    if (e.pagineDaLeggere > 0 && tutti.has(e.id)) continue;      // finché la rilettura non è finita vale la copia completa dell'archivio
    tutti.set(e.id, { ...e, vivo: true });
  }
  return [...tutti.values()].sort((a, b) => (a.dal < b.dal ? 1 : a.dal > b.dal ? -1 : 0));
}
// Indice leggero di una gara: specialità, vincitori, classifica società.
// Nelle gare senza cronometro alcune segreterie scrivono come "tempo" l'ordine d'arrivo: 01.000 al primo, 02.000 al secondo...
// Non sono tempi: qui si tolgono, così l'app mostra posizione e punti invece di "1.000".
const tempoFinto = (r) => r && r.ms != null && r.pos != null && r.ms === r.pos * 1000;
// "Gare abbinate": la segreteria fa correre insieme due categorie e la bacheca le scrive in coda alla specialità
// ("3000 m punti SENIORES F,ALLIEVI F"). Si riscrive in modo leggibile e si tengono da parte i pezzi.
function sistemaAbbinata(g) {
  if (!g || g.abb || !/abbinat/i.test(g.categoria || '')) return;
  const pezzi = String(g.specialita || '').split(/\s*,\s*/);
  const primo = pezzi[0].match(/^(.*?)\s+([A-ZÀ-Ý][A-ZÀ-Ý0-9 ]*\s[FM])$/);
  if (!primo) return;
  const cats = [primo[2], ...pezzi.slice(1)].map((c) => c.trim().match(/^(.+)\s([FM])$/)).filter(Boolean).map((m) => ({ cat: m[1], sesso: m[2] }));
  if (!cats.length) return;
  g.abb = { spec: primo[1], cats };
  g.specialita = `${primo[1]} · ${cats.map((c) => categoria(c.cat, c.sesso)).join(' + ')}`;
}
function senzaTempiFinti(dati) {
  if (!dati || dati.puliti) return dati;
  // una gara pubblicata solo con la classifica finale non ha turni: per il resto dell'app è un elenco vuoto, non un campo che manca
  if (dati.categoria !== undefined && !Array.isArray(dati.turni)) dati.turni = [];
  for (const g of dati.gare || []) if (!Array.isArray(g.turni)) g.turni = [];
  sistemaAbbinata(dati);
  for (const g of dati.gare || []) sistemaAbbinata(g);
  for (const g of dati.gare || []) if (g.primo && g.primo.ms === 1000) g.primo.ms = null;        // nell'indice dell'evento il vincitore ha solo ms
  for (const r of dati.classifica || []) if (tempoFinto(r)) { r.ms = null; delete r.tempo; }
  for (const t of dati.turni || []) for (const b of Array.isArray(t.risultati) ? t.risultati : []) for (const r of b.righe || []) if (tempoFinto(r)) { r.ms = null; delete r.tempo; }
  dati.puliti = true;
  return dati;
}
async function evento(id) { return senzaTempiFinti(await eventoGrezzo(id)); }
async function eventoGrezzo(id) {
  const scelto = (await eventi()).find((e) => e.id === id);
  if (scelto?.vivo) {
    const ev = await vivo('evento/' + id);
    if (ev && !ev.errore) return ev;
  }
  return carica(`evento-${id}.json`);
}
// Una specialità con batterie, turni e classifica. Si riscarica solo se l'indice dice che è cambiata.
const gareVive = new Map();
async function gara(id, chiave) { return senzaTempiFinti(await garaGrezza(id, chiave)); }
async function garaGrezza(id, chiave) {
  const scelto = (await eventi()).find((e) => e.id === id);
  if (scelto?.vivo) {
    const v = (await evento(id)).gare?.find((g) => String(g.chiave) === String(chiave))?.v;
    const nota = gareVive.get(`${id}/${chiave}`);
    if (nota && nota.v === v) return nota.dati;
    const dati = await prendi(`api/gara/${id}/${chiave}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (dati && !dati.errore) { gareVive.set(`${id}/${chiave}`, { v, dati }); return dati; }
    if (nota) return nota.dati;
  }
  return carica(`gara-${id}-${chiave}.json`);
}
// Comunicati ufficiali della federazione: un solo elenco, dal più recente. Si tengono solo i collegamenti al sito federale.
async function comunicati() {
  const live = await vivo('comunicati', 600000);
  // finché l'app non li ha letti dal sito federale vale l'elenco salvato nel progetto
  const c = live && Object.values(live.anni || {}).some((l) => l?.length) ? live : await carica('comunicati.json').catch(() => ({ anni: {} }));
  const lista = Object.entries(c.anni || {}).flatMap(([anno, l]) => (l || []).map((x) => ({ ...x, anno: Number(anno) })))
    .filter((x) => x.titolo && String(x.indirizzo).startsWith('https://www.fisr.it/corsa/comunicati-ufficiali/'));
  lista.sort((a, b) => (a.data === b.data ? (b.numero || 0) - (a.numero || 0) : (a.data || '') < (b.data || '') ? 1 : -1));
  return lista;
}
async function calendario() {
  const live = await vivo('calendario', 600000);
  return Array.isArray(live) && live.length ? live : carica('calendario.json').catch(() => []);
}
async function atleti() {
  const [archivio, live] = await Promise.all([carica('atleti.json').catch(() => []), vivo('atleti', 120000)]);
  const tutti = new Map();
  for (const r of [...archivio, ...(Array.isArray(live) ? live : [])]) {
    const gare = r[6] && !Array.isArray(r[6]) ? r[6] : {};
    const v = tutti.get(r[0]);
    if (v) Object.assign(v.gare, gare);
    else tutti.set(r[0], { k: r[0], nome: r[1], societa: r[2], codice: r[3], provincia: r[4], categorie: r[5], gare: { ...gare } });
  }
  return [...tutti.values()].filter((a) => Object.keys(a.gare).length).map((a) => ({ ...a, eventi: Object.keys(a.gare) }));
}

// ---------- testo ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PICCOLE = new Set(['di', 'del', 'della', 'dei', 'delle', 'e', 'per', 'in', 'a', 'da']);
function nomeProprio(s) {
  return String(s ?? '').toLowerCase()
    .replace(/(^|[\s'’\-.(+\/])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(Citt|Societ)a'/g, '$1à')
    .replace(/\(([a-z]{2})\)/gi, (m, p) => ` (${p.toUpperCase()})`).replace(/\s+/g, ' ')   // province: (BS)
    .replace(/\b(\d+)['*^](?=\s)/g, '$1°');
}
function titolo(s) {
  return nomeProprio(s).split(' ').map((p, i) => (i && PICCOLE.has(p.toLowerCase()) ? p.toLowerCase() : /^[ivx]{2,5}$/i.test(p) ? p.toUpperCase() : p)).join(' ')   // numeri romani nei titoli: XIV, VII
    .replace(/^(\d+)[\^°]?\s/, '$1° ');
}
// I titoli dei comunicati arrivano scritti in tutti i modi: quelli gridati (o con le maiuscole rovesciate) si riportano a un titolo normale.
function titoloComunicato(t) {
  const lettere = t.replace(/[^\p{L}]/gu, '');
  const grandi = lettere.replace(/[^\p{Lu}]/gu, '').length;
  if (!(lettere.length && (grandi / lettere.length > 0.6 || /(^|\s)\p{Ll}\p{Lu}{2,}/u.test(t)))) return t;
  return titolo(t).replace(/\bCat([.\-]?\s)/g, 'cat$1').replace(/(?<![\p{L}])([A-Za-z])((?:\/[A-Za-z0-9]{1,3})+)(?![\p{L}])/gu, (m) => m.toUpperCase()).replace(/\bR12\b/gi, 'R12').replace(/\bCaff\b/g, 'CAFF');
}
const MESI_NOMI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const FUORI = '<svg class="freccia" aria-hidden="true" viewBox="0 0 24 24"><path d="M14 5h5v5M19 5l-8 8M11 7H6v11h11v-5"/></svg>';
function rigaComunicato(c) {
  const fresco = c.data && (Date.parse(oggi()) - Date.parse(c.data)) / 86400000 <= 7;
  return `<a class="voce comunicato" href="${esc(c.indirizzo)}" target="_blank" rel="noopener" data-testo="${esc(`${c.numero ?? ''} ${c.titolo}`.toLowerCase())}">
    <span class="giorno${fresco ? '' : ' passato'}">${c.data ? gm(c.data) : ''}</span>
    <div class="corpo"><div class="nome">${esc(titoloComunicato(c.titolo))}</div><div class="info">${c.numero != null ? `Comunicato n. ${c.numero} · ` : ''}PDF</div></div>
    ${fresco ? '<span class="nuovo">Nuovo</span>' : ''}${FUORI}</a>`;
}
const categoria = (c, s) => `${nomeProprio(c)}${s ? ' ' + s : ''}`;
const ordinale = (pos, sesso) => (pos == null ? '–' : `${pos}${sesso === 'F' ? 'ª' : '°'}`);
const gm = (iso) => { const [, m, g] = iso.split('-'); return `${g}/${m}`; };
function periodo(dal, al, conAnno = true) {
  if (!dal) return '';
  const anno = conAnno ? '/' + dal.slice(2, 4) : '';
  if (!al || al === dal) return gm(dal) + anno;
  if (dal.slice(0, 7) === al.slice(0, 7)) return `${dal.slice(8)}–${gm(al)}${anno}`;
  return `${gm(dal)}–${gm(al)}${anno}`;
}
const quando = (iso) => (iso ? `${gm(iso.slice(0, 10))} · ${iso.slice(11, 16)}` : '');
function tempo(ms) {
  if (ms == null) return '';
  const min = Math.floor(ms / 60000), sec = Math.floor((ms % 60000) / 1000), mil = String(ms % 1000).padStart(3, '0');
  return min ? `${min}:${String(sec).padStart(2, '0')}.${mil}` : `${sec}.${mil}`;
}
const ESITI = { NP: 'Non partito', ELIM: 'Eliminato', DOPP: 'Doppiato', SQ: 'Squalificato', RIT: 'Ritirato' };
function prestazione(r) {
  const pezzi = [];
  if (r.ms != null) pezzi.push(tempo(r.ms));
  if (r.punti != null) pezzi.push(`${r.punti} pt`);
  if (r.esito) pezzi.push(ESITI[r.esito] || r.grezzo || r.esito);
  return pezzi.join(' · ');
}
const TURNO = { QUALIFICAZIONE: 'Qualifica', SEMIFINALE: 'Semifinale', FINALE: 'Finale', QUARTI: 'Quarti', BATTERIE: 'Batterie' };
const turno = (t) => TURNO[t?.nome] || (t?.nome ? nomeProprio(t.nome) : 'Gara');
function stagioneDi(d = new Date()) { const a = d.getMonth() >= 9 ? d.getFullYear() : d.getFullYear() - 1; return `${a}/${String(a + 1).slice(2)}`; }
const oggi = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
const classificati = (g) => (g.classifica || []).filter((r) => r.pos != null).length;
// la bacheca è "in diretta" se l'ultimo aggiornamento è di meno di mezz'ora fa (ora italiana)
const inDiretta = (iso) => { if (!iso) return false; const ora = new Date(new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }).replace(' ', 'T')); return Math.abs(ora - new Date(iso)) < 30 * 60000; };

// ---------- pezzi di pagina ----------
const freccia = '<svg class="freccia" aria-hidden="true" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
const lente = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';
const link = (rotta, classe, dentro) => `<a href="#/${esc(rotta)}" data-r="${esc(rotta)}" class="${classe}">${dentro}</a>`;
const indietro = (rotta, testo) => link(rotta, 'indietro', `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg><span>${esc(testo)}</span>`);
// Il bottone "Indietro" riporta alla schermata da cui si è arrivati; se non ce n'è una (pagina aperta da un link), a quella indicata.
const torna = (rotta) => `<button type="button" class="torna" data-torna="${esc(rotta)}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>Indietro</button>`;
// In una gara a tempo (più della metà dei classificati ha un tempo) un tempo mancante va detto, non lasciato vuoto.
const aTempo = (righe) => { const c = righe.filter((r) => r.pos != null); return c.length > 1 && c.filter((r) => r.ms != null).length * 2 > c.length; };
const SENZA_TEMPO = '<b class="spento">—</b><small>tempo non pubblicato</small>';
// Nella classifica finale la bacheca scrive nella stessa colonna punti, esiti ("ELIM", "NP"...) e punteggi con penalità.
const ESITO_SCRITTO = [[/^n\.?\s?p/i, 'Non partito'], [/^el.*t\.?\s?p/i, 'Eliminato T.P.'], [/^el/i, 'Eliminato'], [/^dop/i, 'Doppiato'], [/^(squal|sq)/i, 'Squalificato'], [/^rit/i, 'Ritirato']];
function valoreScritto(v) {
  if (typeof v === 'number') return { testo: `${v} pt`, nota: '' };
  const t = String(v).trim();
  for (const [re, nome] of ESITO_SCRITTO) if (re.test(t)) return { testo: nome, nota: '', esito: true };
  const n = t.match(/=\s*([\d.,]+)\s*$/) || t.match(/^([\d.,]+)/);
  return n ? { testo: `${n[1]} pt`, nota: t === n[1] ? '' : t } : { testo: t, nota: '' };
}
// Cosa mostrare a destra di una riga di classifica: { testo, nota, spento }
function esitoClassifica(g, r, cronometrata) {
  if (r.ms != null) return { testo: tempo(r.ms), nota: r.valore != null ? valoreScritto(r.valore).testo : '' };
  if (r.valore != null) return valoreScritto(r.valore);
  if (r.esito) return { testo: ESITI[r.esito] || r.esito, nota: '', esito: true };
  if (cronometrata && r.pos != null) return { testo: '—', nota: 'tempo non pubblicato', prima: tempoPrima(g, r.k), spento: true };
  return { testo: '', nota: '' };
}
function tempoPrima(g, k) {
  if (!k) return '';
  for (const t of [...g.turni].reverse()) for (const b of t.risultati || []) { const r = b.righe.find((x) => x.k === k && x.ms != null); if (r) return `${turno(t).toLowerCase()} ${tempo(r.ms)}`; }
  return '';
}
const etichetta = (t, lato = '') => `<div class="etichetta">${esc(t)}${lato ? `<span>${esc(lato)}</span>` : ''}</div>`;
const campoCerca = (q = '') => `<div class="cerca">${lente}<label for="q" hidden>Cerca</label><input id="q" type="search" autocomplete="off" placeholder="Cerca atleta, società o gara" value="${esc(q)}"></div>`;

function cartaEvento(e, viva = false) {
  const segni = e.dettaglio === 'completo' ? '<span class="segno pieno">Batterie e turni salvati</span>' : '<span class="segno">Solo classifiche finali</span>';
  return link(`e/${e.id}`, `carta${viva ? ' viva' : ''}`, `
    <div class="alto"><span>${esc(nomeProprio(e.luogo))} · ${periodo(e.dal, e.al)}</span>${viva && e.aggiornato ? `<span>Agg. ${quando(e.aggiornato)}</span>` : ''}</div>
    <strong>${esc(titolo(e.nome))}</strong>
    <div class="sotto">${e.gare} gare · ${e.atleti} atleti · ${e.societa} società</div>
    ${viva ? '' : `<div class="segni">${segni}</div>`}`);
}

// ---------- viste ----------
let cercato = '';
const filtri = new Map();

// Le gare già concluse di una manifestazione (hanno la classifica finale), dalla più recente.
// L'ordine è quello del programma della giornata; quelle che il programma non nomina (giorni prima) vanno in fondo.
function gareDisputate(ev) {
  const posto = new Map();
  leggiProgramma(ev).numerate.forEach((r, i) => { for (const c of r.chiavi || []) posto.set(String(c), i); });
  return ev.gare.filter((g) => g.primo || g.classificati)
    .map((g) => ({ g, ordine: posto.has(String(g.chiave)) ? posto.get(String(g.chiave)) : -1000 + (Number(g.numero) || 0) }))
    .sort((a, b) => b.ordine - a.ordine).map((x) => x.g);
}
function rigaDisputata(id, g) {
  const p = g.primo || {};
  const chi = p.atleta ? `${ordinale(1, g.sesso)} ${nomeProprio(p.atleta)}${p.societa ? ' · ' + p.societa : ''}` : p.societa ? `1ª ${p.societa}` : 'classifica finale';
  const v = p.ms != null ? tempo(p.ms) : typeof p.valore === 'number' ? `${p.valore} pt` : '';
  return link(`e/${id}/g/${g.chiave}/c`, 'voce', `<div class="corpo"><div class="nome">${esc(categoria(g.categoria, g.sesso))} · ${esc(g.specialita)}</div><div class="info">${esc(chi)}</div></div>${v ? `<div class="lato"><b class="verde">${esc(v)}</b></div>` : ''}${freccia}`);
}
const rigaManifestazione = (e) => link(`e/${e.id}`, 'voce', `
        <span class="giorno passato">${periodo(e.dal, e.al, false)}</span><div class="corpo"><div class="nome">${esc(titolo(e.nome))}</div><div class="info">${esc(nomeProprio(e.luogo))} · ${e.gare} gare · ${e.atleti} atleti</div></div>${freccia}`);
function riquadroDisputate(ev, quante = 3) {
  const fatte = ev ? gareDisputate(ev) : [];
  if (!fatte.length) return '';
  const chiave = `disputate-${ev.id}`, altre = fatte.slice(quante);
  return `${etichetta('Ultime gare disputate', `${fatte.length} conclus${fatte.length === 1 ? 'a' : 'e'}`)}
    <div class="lista">${fatte.slice(0, quante).map((g) => rigaDisputata(ev.id, g)).join('')}</div>
    ${altre.length ? `<details class="altre-gare" data-programma="${esc(chiave)}"${programmaAperto.has(chiave) ? ' open' : ''}><summary>Vedi le altre ${altre.length}<span>dalla più recente</span></summary><div class="lista">${altre.map((g) => rigaDisputata(ev.id, g)).join('')}</div></details>` : ''}`;
}

async function vistaGare() {
  const [ev, cal, com] = await Promise.all([eventi(), calendario(), comunicati().catch(() => [])]);
  const prossime = cal.filter((c) => c.al >= oggi());
  const [ultima, ...altre] = ev;
  const diretta = ultima && inDiretta(ultima.aggiornato);
  const prossima = prossime[0];
  const giorni = prossima ? Math.max(0, Math.round((Date.parse(prossima.dal) - Date.parse(oggi())) / 86400000)) : null;
  const pieno = ultima ? await evento(ultima.id).catch(() => null) : null;
  const miei = pieno && haPreferiti() ? riquadroMiei(await mieiInEvento(pieno).catch(() => null), 3) : '';
  return `
    <section class="eroe">
      <canvas id="pista" aria-hidden="true"></canvas>
      <div class="eroe-testo">
        <div class="marca con-logo"><img src="icon.svg" alt="" width="52" height="52">NEOS SKATE</div>
        <h1>Pattinaggio corsa</h1>
        <div class="sotto">Gare nazionali e trofei · stagione ${stagioneDi()}</div>
      </div>
    </section>
    ${campoCerca(cercato)}
    <div id="esiti"></div>
    <div id="sezioni">
      ${ultima ? link(`e/${ultima.id}`, `vetrina${diretta ? ' diretta' : ''}`, `
        <div class="alto"><span class="stato"><i></i>${diretta ? 'In diretta' : 'Ultima gara'}</span><span>${diretta ? 'Agg. ' + quando(ultima.aggiornato) : periodo(ultima.dal, ultima.al)}</span></div>
        <strong>${esc(titolo(ultima.nome))}</strong>
        <div class="sotto">${esc(nomeProprio(ultima.luogo))}${diretta ? '' : ' · ultimo aggiornamento ' + quando(ultima.aggiornato)}</div>
        ${ultima.pagineDaLeggere > 0 ? `<div class="sotto"><span class="nuovo">Lettura in corso</span> mancano ${ultima.pagineDaLeggere} pagine</div>` : ''}
        <div class="numeri"><div><b data-conta="${ultima.gare}">${ultima.gare}</b><span>gare</span></div><div><b data-conta="${ultima.atleti}">${ultima.atleti}</b><span>atleti</span></div><div><b data-conta="${ultima.societa}">${ultima.societa}</b><span>società</span></div></div>
        <span class="apri">Apri la gara ${freccia}</span>`) : '<p class="vuoto">Nessuna gara in archivio.</p>'}
      ${miei}
      ${riquadroDisputate(pieno)}
      ${prossima ? `<div class="etichetta">${giorni === 0 ? 'Gara di oggi' : 'Prossima gara'}${link('calendario', 'verde', `vedi tutte e ${prossime.length}`)}</div>` + `<div class="conto">${giorni === 0 ? '<div class="giorni oggi"><b>Oggi</b><span>si corre</span></div>' : `<div class="giorni"><b data-conta="${giorni}">${giorni}</b><span>${giorni === 1 ? 'giorno' : 'giorni'}</span></div>`}<div class="corpo"><div class="nome">${esc(titolo(prossima.nome))}</div><div class="info">${esc(prossima.luogo ? nomeProprio(prossima.luogo) : 'luogo da definire')} · ${periodo(prossima.dal, prossima.al)}${prossima.nota ? ' · ' + esc(prossima.nota) : ''}</div></div></div>` : ''}
      ${prossime.length > 1 ? `<div class="lista">${prossime.slice(1, 4).map((c) => `
        <div class="voce"><span class="giorno">${periodo(c.dal, c.al, false)}</span><div class="corpo"><div class="nome">${esc(titolo(c.nome))}</div><div class="info">${esc(c.luogo ? nomeProprio(c.luogo) : 'luogo da definire')}${c.nota ? ' · ' + esc(c.nota) : ''}</div></div></div>`).join('')}</div>${link('calendario', 'indietro', `Tutto il calendario · ${prossime.length} gare`)}` : ''}
      ${com.length ? `<div class="etichetta">Comunicati della federazione${link('comunicati', 'verde', `vedi tutti e ${com.length}`)}</div><div class="lista">${com.slice(0, 3).map(rigaComunicato).join('')}</div>` : ''}
      ${altre.length ? etichetta('Ultime manifestazioni', String(altre.length)) + `<div class="lista">${altre.slice(0, 3).map(rigaManifestazione).join('')}</div>` + (altre.length > 3 ? `<details class="altre-gare" data-programma="manifestazioni"${programmaAperto.has('manifestazioni') ? ' open' : ''}><summary>Vedi le altre ${altre.length - 3}<span>dalla più recente</span></summary><div class="lista">${altre.slice(3).map(rigaManifestazione).join('')}</div></details>` : '') : ''}
      <p class="piccolo" id="controllo"></p>
    </div>`;
}

// ---------- movimento della home ----------
const fermo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Pista in prospettiva: le corsie corrono verso chi guarda.
function avviaPista(tela) {
  const ctx = tela.getContext('2d');
  if (!ctx) return;
  let w = 0, h = 0, prima = performance.now();
  const nuova = (sparsa) => ({ corsia: Math.floor(Math.random() * 9) - 4 + (Math.random() - 0.5) * 0.3, z: sparsa ? Math.random() : 1, v: 0.22 + Math.random() * 0.5 });
  const strisce = Array.from({ length: 54 }, () => nuova(true));
  const misura = () => { const d = Math.min(window.devicePixelRatio || 1, 2); w = tela.clientWidth; h = tela.clientHeight; tela.width = w * d; tela.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
  function passo(ora) {
    if (!tela.isConnected) return;
    const dt = Math.min(0.05, (ora - prima) / 1000); prima = ora;
    ctx.clearRect(0, 0, w, h);
    const ox = w * 0.74, oy = h * 0.12, largo = w * 0.36, fondo = h + 24;
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(61,220,132,0.09)';
    for (let c = -5; c <= 5; c++) { ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + c * largo, fondo); ctx.stroke(); }
    ctx.lineCap = 'round';
    for (const s of strisce) {
      s.z -= s.v * dt;
      if (s.z <= 0.02) Object.assign(s, nuova(false));
      const p = 1 - s.z, q = p * p, p0 = Math.max(0, p - 0.05 - 0.1 * p), q0 = p0 * p0;
      ctx.strokeStyle = `rgba(61,220,132,${(0.06 + 0.55 * q).toFixed(3)})`;
      ctx.lineWidth = 0.6 + 2.6 * q;
      ctx.beginPath(); ctx.moveTo(ox + s.corsia * largo * q0, oy + (fondo - oy) * q0); ctx.lineTo(ox + s.corsia * largo * q, oy + (fondo - oy) * q); ctx.stroke();
    }
    if (!fermo()) requestAnimationFrame(passo);
  }
  misura();
  if (window.ResizeObserver) new ResizeObserver(misura).observe(tela);
  requestAnimationFrame(passo);
}

// I numeri salgono fino al valore vero.
function contaSu(radice) {
  if (fermo()) return;
  for (const el of radice.querySelectorAll('[data-conta]')) {
    const fine = Number(el.dataset.conta);
    if (!Number.isFinite(fine) || fine < 4) continue;
    const inizio = performance.now(), da = Math.round(fine * 0.55);
    const passo = (ora) => {
      if (!el.isConnected) return;
      const t = Math.min(1, (ora - inizio) / 900), dolce = 1 - Math.pow(1 - t, 3);
      el.textContent = Math.round(da + (fine - da) * dolce);
      if (t < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }
}

// La carta in vetrina si inclina seguendo il dito o il mouse.
function avviaInclinazione(carta) {
  if (fermo()) return;
  carta.addEventListener('pointermove', (e) => {
    const r = carta.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    carta.style.transform = `perspective(700px) rotateY(${(x * 7).toFixed(2)}deg) rotateX(${(-y * 7).toFixed(2)}deg)`;
    carta.style.setProperty('--luce-x', `${((x + 0.5) * 100).toFixed(0)}%`);
    carta.style.setProperty('--luce-y', `${((y + 0.5) * 100).toFixed(0)}%`);
  });
  const riposo = () => { carta.style.transform = ''; };
  carta.addEventListener('pointerleave', riposo);
  carta.addEventListener('pointercancel', riposo);
}

// Giostra dei vincitori: si riempie con le classifiche e scorre da sola finché non la tocchi.
async function riempiPalco(palco) {
  const id = palco.dataset.gara;
  const ev = await evento(id).catch(() => null);
  if (!palco.isConnected) return;
  const primi = (ev?.gare || []).map((g) => ({ g, p: g.primo })).filter((x) => x.p);
  if (!primi.length) { palco.previousElementSibling?.remove(); palco.remove(); return; }
  palco.innerHTML = primi.map(({ g, p }) => link(`e/${id}/g/${g.chiave}/c`, 'podio', `
    <div class="alto"><span class="segno">${esc(categoria(g.categoria, g.sesso))}</span><span>${esc(g.specialita)}</span></div>
    <strong>${esc(p.atleta ? nomeProprio(p.atleta) : p.societa)}</strong>
    <div class="basso"><span>${esc(p.atleta ? p.societa : '')}</span>${p.ms != null ? `<span class="misura"><small>tempo</small><b>${esc(tempo(p.ms))}</b></span>` : typeof p.valore === 'number' ? `<span class="misura"><small>punti</small><b>${esc(p.valore)}</b></span>` : ''}</div>`)).join('');
  if (fermo()) return;
  let toccata = false;
  const ferma = () => { toccata = true; };
  ['pointerdown', 'wheel', 'keydown', 'touchstart'].forEach((t) => palco.addEventListener(t, ferma, { passive: true }));
  const giro = setInterval(() => {
    if (!palco.isConnected || toccata) { clearInterval(giro); return; }
    if (document.hidden) return;
    const passo = (palco.firstElementChild?.offsetWidth || 240) + 10;
    const fine = palco.scrollLeft + palco.clientWidth >= palco.scrollWidth - 4;
    palco.scrollTo({ left: fine ? 0 : palco.scrollLeft + passo, behavior: 'smooth' });
  }, 3200);
}

// Quando sono state guardate le bacheche federali l'ultima volta, e quando sarà la prossima.
async function riempiControllo() {
  const el = document.getElementById('controllo');
  if (!el) return;
  const s = await vivo('stato', 60000);
  if (!el.isConnected || !s?.ultimoGiro?.quando) return;
  const ora = (iso) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  const giorno = (iso) => { const g = new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }); return g === oggi() ? 'oggi' : 'il ' + gm(g); };
  const ogni = s.ritmo?.ogniMinuti;
  const passo = !ogni ? '' : ogni <= 1 ? ' · controllo ogni minuto' : s.ritmo.prossimoControllo ? ` · prossimo alle ${ora(s.ritmo.prossimoControllo)}` : '';
  el.textContent = `Bacheche federali controllate ${giorno(s.ultimoGiro.quando)} alle ${ora(s.ultimoGiro.quando)}${passo}`;
}

function animaPagina() {
  riempiControllo();
  const tela = document.getElementById('pista');
  if (tela) avviaPista(tela);
  const palco = document.getElementById('palco');
  if (palco) riempiPalco(palco);
  const vetrina = app.querySelector('.vetrina');
  if (vetrina) avviaInclinazione(vetrina);
  contaSu(app);
}

async function vistaCerca() {
  return `<header class="testata"><h1>Cerca</h1><div class="sotto">Atleti, società e gare in archivio</div></header>${campoCerca(cercato)}<div id="esiti"></div><div id="sezioni"><p class="vuoto">Scrivi almeno due lettere.</p></div>`;
}

async function esitiCerca(q) {
  const parole = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (q.trim().length < 2) return '';
  const [tutti, ev] = await Promise.all([atleti(), eventi()]);
  const dentro = (s) => parole.every((p) => s.toLowerCase().includes(p));
  const trovati = tutti.filter((a) => dentro(a.nome));
  const soc = new Map();
  for (const a of tutti) if (a.codice != null && dentro(a.societa)) soc.set(a.codice, { nome: a.societa, provincia: a.provincia, n: (soc.get(a.codice)?.n || 0) + 1 });
  const gare = ev.filter((e) => dentro(`${e.nome} ${e.luogo}`));
  if (!trovati.length && !soc.size && !gare.length) return `<p class="vuoto">Nessun risultato per "${esc(q)}".</p>`;
  return `
    ${trovati.length ? etichetta('Atleti', String(trovati.length)) + `<div class="lista">${trovati.slice(0, 30).map((a) => link(`a/${a.k}`, 'voce', `<div class="corpo"><div class="nome">${esc(nomeProprio(a.nome))}</div><div class="info">${esc(a.societa)}${a.provincia ? ` (${esc(a.provincia)})` : ''} · ${esc(nomeProprio(a.categorie))}</div></div>${freccia}`)).join('')}</div>` : ''}
    ${soc.size ? etichetta('Società', String(soc.size)) + `<div class="lista">${[...soc].slice(0, 12).map(([codice, s]) => link(`s/${codice}`, 'voce', `<div class="corpo"><div class="nome">${esc(s.nome)}${s.provincia ? ` (${esc(s.provincia)})` : ''}</div><div class="info">${s.n} atleti in archivio</div></div>${freccia}`)).join('')}</div>` : ''}
    ${gare.length ? etichetta('Gare', String(gare.length)) + gare.map((e) => cartaEvento(e)).join('') : ''}`;
}

// ---------- i miei: atleti e società seguiti ----------
// Restano su questo telefono (niente registrazione). Se il telefono non lo permette, valgono finché l'app resta aperta.
const CHIAVE_PREFERITI = 'neos-skate-preferiti';
function leggiPreferiti() {
  try { const p = JSON.parse(localStorage.getItem(CHIAVE_PREFERITI) || '{}'); return { atleti: Array.isArray(p.atleti) ? p.atleti.map(String) : [], societa: Array.isArray(p.societa) ? p.societa.map(String) : [] }; } catch { return { atleti: [], societa: [] }; }
}
const preferiti = leggiPreferiti();
const salvaPreferiti = () => { try { localStorage.setItem(CHIAVE_PREFERITI, JSON.stringify(preferiti)); } catch { /* restano in memoria */ } };
const seguito = (tipo, id) => preferiti[tipo].includes(String(id));
const haPreferiti = () => preferiti.atleti.length + preferiti.societa.length > 0;
const STELLA = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>';
const stella = (tipo, id) => `<button type="button" class="stella${seguito(tipo, id) ? ' accesa' : ''}" data-segui="${tipo}:${esc(id)}" aria-pressed="${seguito(tipo, id)}">${STELLA}${seguito(tipo, id) ? 'Nei miei' : 'Segui'}</button>`;

// I miei atleti dentro una manifestazione: chi deve ancora correre (ordine di partenza uscito, turno non ancora corso) e i risultati.
async function mieiInEvento(ev) {
  if (!haPreferiti()) return null;
  const miei = (await atleti()).filter((a) => a.gare[ev.id] && (seguito('atleti', a.k) || seguito('societa', a.codice)));
  const vuoto = { atleti: miei, prossimi: [], risultati: [] };
  if (!miei.length) return vuoto;
  const perK = new Map(miei.map((a) => [a.k, a]));
  const gare = (await Promise.all([...new Set(miei.flatMap((a) => a.gare[ev.id]))].map((c) => gara(ev.id, c).catch(() => null)))).filter(Boolean);
  const posto = new Map();
  leggiProgramma(ev).numerate.forEach((r, i) => { if (r.chiave != null) posto.set(`${r.chiave}/${r.turnoN ?? ''}`, i); });
  // posto nel programma di oggi; le gare che non ci sono (giorni precedenti) vanno in coda
  const ordine = (g, t, fuori = 1000) => posto.get(`${g.chiave}/${t?.n ?? ''}`) ?? fuori + (Number(g.numero) || 0) + (t?.n || 0) / 10;
  for (const g of gare) {
    const nomeGara = `${categoria(g.categoria, g.sesso)} · ${g.specialita}`;
    const visti = new Set();
    const ultimo = g.turni[g.turni.length - 1];
    for (const cl of g.classifica || []) if (perK.has(cl.k)) { visti.add(cl.k); vuoto.risultati.push({ a: perK.get(cl.k), info: `${nomeGara} · classifica`, rotta: `e/${ev.id}/g/${g.chiave}/c`, lato: latoAtleta(g, cl), ordine: ordine(g, ultimo, -1000) + 0.5 }); }
    for (const t of [...g.turni].reverse()) {
      const corso = (t.risultati || []).length > 0;
      for (const b of t.risultati || []) for (const r of b.righe) if (perK.has(r.k) && !visti.has(r.k)) { visti.add(r.k); vuoto.risultati.push({ a: perK.get(r.k), info: `${nomeGara} · ${turno(t)}`, rotta: `e/${ev.id}/g/${g.chiave}/t${t.n}`, lato: `<b${r.qualificato ? ' class="verde"' : ''}>${esc(prestazione(r) || '–')}</b><small>${r.pos != null ? ordinale(r.pos, g.sesso) : ''}${b.n ? ` batt. ${b.n}` : ''}${r.qualificato ? ' · qualificat' + (g.sesso === 'F' ? 'a' : 'o') : ''}</small>`, ordine: ordine(g, t, -1000) }); }
      if (!corso) for (const b of t.partenza || []) for (const r of b.righe) if (perK.has(r.k)) vuoto.prossimi.push({ a: perK.get(r.k), info: `${nomeGara}${t.nome ? ' · ' + turno(t) : ''}`, rotta: `e/${ev.id}/g/${g.chiave}/p${t.n}`, lato: `<b>${b.n ? `Batteria ${b.n}` : 'In partenza'}</b><small>${r.pettorale != null ? `n. ${r.pettorale}` : ''}</small>`, ordine: ordine(g, t), batteria: b.n || 0 });
    }
  }
  vuoto.prossimi.sort((x, y) => x.ordine - y.ordine || x.batteria - y.batteria);
  vuoto.risultati.sort((x, y) => y.ordine - x.ordine);
  return vuoto;
}
const rigaMia = (x) => link(x.rotta, 'voce', `<div class="corpo"><div class="nome">${esc(nomeProprio(x.a.nome))}</div><div class="info">${esc(x.info)}</div></div><div class="lato">${x.lato}</div>`);
// Riquadro "I miei" per una manifestazione; con un limite mostra solo i primi e rimanda alla pagina completa.
function riquadroMiei(m, limite = 0) {
  if (!m || (!m.prossimi.length && !m.risultati.length)) return '';
  const taglia = (righe) => (limite ? righe.slice(0, limite) : righe);
  const altro = limite && (m.prossimi.length > limite || m.risultati.length > limite);
  return `<section class="miei">
    ${m.prossimi.length ? `<div class="etichetta"><b>${STELLA}I miei · devono correre</b><span>${m.prossimi.length}</span></div><div class="lista">${taglia(m.prossimi).map(rigaMia).join('')}</div>` : ''}
    ${m.risultati.length ? `<div class="etichetta"><b>${STELLA}I miei · risultati</b><span>${m.risultati.length}</span></div><div class="lista">${taglia(m.risultati).map(rigaMia).join('')}</div>` : ''}
    ${altro ? link('miei', 'indietro', `Tutti i miei · ${m.atleti.length} atleti in gara`) : ''}</section>`;
}

async function vistaMiei() {
  const cima = `<header class="testata"><div class="riga-alta">${indietro('', 'Gare')}${torna('')}</div><h1>I miei</h1><div class="sotto">Gli atleti e le società che segui. Restano su questo telefono.</div></header>`;
  if (!haPreferiti()) return `${cima}
    <div class="avviso"><span class="q">${STELLA}</span><div>Apri la scheda di un atleta o di una società e tocca <b>Segui</b>: qui troverai quando corrono e i loro risultati.</div></div>
    ${link('cerca', 'bottone', `${lente}Cerca un atleta o una società`)}`;
  const [tutti, ev] = await Promise.all([atleti(), eventi().catch(() => [])]);
  const ultima = ev[0];
  const pieno = ultima ? await evento(ultima.id).catch(() => null) : null;
  const m = pieno ? await mieiInEvento(pieno).catch(() => null) : null;
  const mieiAtleti = preferiti.atleti.map((k) => tutti.find((a) => a.k === k)).filter(Boolean);
  const mieSocieta = preferiti.societa.map((c) => { const loro = tutti.filter((a) => String(a.codice) === c); return loro.length ? { codice: c, nome: loro[0].societa, provincia: loro[0].provincia, n: loro.length } : null; }).filter(Boolean);
  return `${cima}
    ${ultima ? link(`e/${ultima.id}`, 'etichetta', `${esc(titolo(ultima.nome))}<span>${inDiretta(ultima.aggiornato) ? 'in diretta' : periodo(ultima.dal, ultima.al)}</span>`) : ''}
    ${riquadroMiei(m) || (ultima ? '<p class="piccolo">Nessuno dei tuoi in questa gara.</p>' : '')}
    ${mieiAtleti.length ? etichetta('Atleti che segui', String(mieiAtleti.length)) + `<div class="lista">${mieiAtleti.map((a) => link(`a/${a.k}`, 'voce', `<div class="corpo"><div class="nome">${esc(nomeProprio(a.nome))}</div><div class="info">${esc(a.societa)}${a.provincia ? ` (${esc(a.provincia)})` : ''} · ${esc(nomeProprio(a.categorie))}</div></div>${freccia}`)).join('')}</div>` : ''}
    ${mieSocieta.length ? etichetta('Società che segui', String(mieSocieta.length)) + `<div class="lista">${mieSocieta.map((x) => link(`s/${x.codice}`, 'voce', `<div class="corpo"><div class="nome">${esc(x.nome)}${x.provincia ? ` (${esc(x.provincia)})` : ''}</div><div class="info">${x.n} atleti in archivio</div></div>${freccia}`)).join('')}</div>` : ''}`;
}

// ---------- programma della giornata ----------
// La segreteria lo scrive a mano in cima alla bacheca, ognuna a modo suo: l'app lo collega alle gare dove riesce, e dove non riesce lo mostra com'è.
// le categorie come le scrivono a mano le segreterie -> come le chiama la bacheca
const CATEGORIE_SCRITTE = [[/\br\s?12\b/g, 'ragazzi 12'], [/\bjunior\b/g, 'juniores'], [/\bsenior\b/g, 'seniores'], [/\ballieve\b/g, 'allievi'], [/\bragazze\b/g, 'ragazzi'], [/\besordiente\b/g, 'esordienti'], [/\bgiovanissim[aeo]\b/g, 'giovanissimi']];
const paroleDi = (s) => CATEGORIE_SCRITTE.reduce((t, [re, nome]) => t.replace(re, nome), String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2').replace(/(\d)([a-z])/g, '$1 $2').replace(/[.\-()',:]/g, ' ').replace(/\bfemm\w*/g, 'f').replace(/\bmasch\w*/g, 'm')).split(/\s+/).filter(Boolean);
const TURNI_SCRITTI = [[/^qual/, 'QUALIFICAZIONE'], [/^semi/, 'SEMIFINALE'], [/^final|^finl/, 'FINALE'], [/^quart/, 'QUARTI']];
const turnoScritto = (w) => { for (const [re, nome] of TURNI_SCRITTI) if (re.test(w)) return nome; return null; };
// Una riga del programma può valere per più categorie: "MASTER OVER 30-40-50-60 F ..." oppure "ALLIEVI E SENIOR F ..."
function gruppoDiCategorie(w) {
  if (w[0] === 'master' && w[1] === 'over') {
    let i = 2; const eta = [];
    while (/^\d+$/.test(w[i] || '')) eta.push(w[i++]);
    return eta.length > 1 && /^[fm]$/.test(w[i] || '') ? { cats: eta.map((e) => ['master', 'over', e]), sesso: w[i], resto: w.slice(i + 1), nome: `Master Over ${eta.join('-')} ${w[i].toUpperCase()}` } : null;
  }
  const iS = w.findIndex((x) => /^[fm]$/.test(x));
  if (iS < 3 || !w.slice(0, iS).includes('e')) return null;
  const cats = [[]];
  for (const x of w.slice(0, iS)) { if (x === 'e') cats.push([]); else cats[cats.length - 1].push(x); }
  if (!cats.every((c) => c.length)) return null;
  return { cats, sesso: w[iS], resto: w.slice(iS + 1), nome: cats.map((c) => categoria(c.join(' ').toUpperCase(), w[iS].toUpperCase())).join(' + ') };
}
function leggiProgramma(ev) {
  const gare = ev.gare.map((g) => ({ g, cat: [...paroleDi(g.categoria), ...(g.sesso ? [g.sesso.toLowerCase()] : [])], spec: paroleDi(g.abb ? g.abb.spec : g.specialita) }));
  const cifre = (a) => a.filter((x) => /\d/.test(x)).join(' ');
  const dentro = (a, b) => a.length > 0 && a.every((x) => b.includes(x));
  const stessaSpec = (x, spec) => cifre(x.spec) === cifre(spec) && (dentro(spec, x.spec) || dentro(x.spec, spec));
  const uguali = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const quanteBatterie = (n) => (n ? `${n} ${n === 1 ? 'batteria' : 'batterie'}` : '');
  // cosa resta dopo la categoria: la specialità e, se c'è, il nome del turno
  const codaDi = (resto) => {
    const iT = resto.findIndex((x) => turnoScritto(x));
    return { nomeTurno: iT >= 0 ? turnoScritto(resto[iT]) : null, spec: (iT >= 0 ? resto.slice(0, iT) : resto).filter((x, i, a) => !(/^batt/.test(x) || (/^\d+$/.test(x) && /^batt/.test(a[i + 1] || '')))) };
  };
  let giorno = null;
  // primo passo: a quali gare porta ogni riga
  const bozze = (ev.programma || []).map((p) => {
    if (!p.n) {
      const d = /programma/i.test(p.testo) && p.testo.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
      if (d) giorno = `${d[3].length === 2 ? '20' + d[3] : d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`;
      return { titolo: p.testo };
    }
    const w = paroleDi(p.testo);
    const batterie = Number((p.testo.match(/(\d+)\s*batt/i) || [])[1]) || null;
    const gruppo = gruppoDiCategorie(w);
    if (gruppo) {
      const { nomeTurno, spec } = codaDi(gruppo.resto);
      const voluti = gruppo.cats.map((c) => [...c, gruppo.sesso]);
      const trovate = [];
      // la gara abbinata che le contiene tutte, oppure una gara per categoria
      const abbinata = gare.find((x) => x.g.abb && x.g.abb.cats.length === voluti.length && voluti.every((v) => x.g.abb.cats.some((c) => uguali([...paroleDi(c.cat), c.sesso.toLowerCase()], v))) && stessaSpec(x, spec));
      // (la gara abbinata ha solo l'ordine di partenza: risultati e classifiche escono poi categoria per categoria)
      if (abbinata) trovate.push(abbinata.g);
      for (const v of voluti) { const sue = gare.filter((x) => uguali(x.cat, v) && stessaSpec(x, spec)); if (sue.length === 1) trovate.push(sue[0].g); }
      const specScritta = trovate[0] ? (trovate[0].abb ? trovate[0].abb.spec : trovate[0].specialita) : spec.join(' ');
      return { n: p.n, gare: trovate, nomeTurno, batterie, nome: `${gruppo.nome} · ${specScritta}`, piu: !abbinata, attese: voluti.length };
    }
    const stessaCat = gare.filter((x) => x.cat.every((c, i) => w[i] === c));
    const lungo = Math.max(0, ...stessaCat.map((x) => x.cat.length));
    const { nomeTurno, spec } = codaDi(w.slice(lungo));
    const trovate = stessaCat.filter((x) => x.cat.length === lungo && stessaSpec(x, spec));
    // se i numeri non aiutano ("destrezza S" contro "Destrezza 3") basta la parola della specialità, purché nella categoria ce ne sia una sola
    const perParola = trovate.length ? [] : stessaCat.filter((x) => x.cat.length === lungo && spec[0]?.length >= 5 && x.spec[0] === spec[0]);
    const g = trovate.length === 1 ? trovate[0].g : perParola.length === 1 ? perParola[0].g : (trovate.find((x) => x.spec.join(' ') === spec.join(' ')) || {}).g;
    if (g) return { n: p.n, gare: [g], nomeTurno, batterie, nome: `${categoria(g.categoria, g.sesso)} · ${g.specialita}` };
    // gara che la bacheca non pubblica (o scritta in un modo che non riconosco): resta il testo della segreteria
    const m = p.testo.match(/^(.+?)\s+(F|M|FEMM\w*\.?|MASCH\w*\.?)\s+(.*)$/i);
    const coda = m ? m[3].replace(/\s*[-–]?\s*\(?\b(QUALIF|SEMIF|FINAL|QUART)\w*\.?.*$/i, '').replace(/[\s\-–]+$/, '') : '';
    return { n: p.n, gare: [], nomeTurno, batterie, nome: m ? `${categoria(m[1], m[2][0].toUpperCase())} · ${coda || m[3]}` : p.testo };
  });
  // secondo passo: quale turno. Prima per nome; poi, se il programma lo chiama in un altro modo ("quarti" per la "qualificazione"),
  // per posto: la prima riga di quella gara con il suo primo turno, purché nessun'altra riga lo abbia già preso per nome.
  const perNome = (g, nome) => (nome ? g.turni.find((x) => (x.nome || '').toUpperCase().startsWith(nome.slice(0, 5))) || (nome === 'FINALE' && g.turni.length === 1 && !g.turni[0].nome ? g.turni[0] : null) : g.turni[g.turni.length - 1]) || null;
  const presi = new Map(), posti = new Map();
  for (const r of bozze) for (const g of r.gare || []) {
    const t = perNome(g, r.nomeTurno);
    if (t && r.nomeTurno) { if (!presi.has(g.chiave)) presi.set(g.chiave, new Set()); presi.get(g.chiave).add(t.n); }
  }
  const turnoDi = (r, g) => {
    const k = posti.get(g.chiave) || 0; posti.set(g.chiave, k + 1);
    const t = perNome(g, r.nomeTurno);
    if (t || !r.nomeTurno) return t;
    const alPosto = g.turni[k];
    return alPosto && !presi.get(g.chiave)?.has(alPosto.n) ? alPosto : null;
  };
  const righe = bozze.map((r) => {
    if (r.titolo) return r;
    if (!r.gare.length) return { n: r.n, nome: r.nome, info: [r.nomeTurno ? TURNO[r.nomeTurno] : '', quanteBatterie(r.batterie)].filter(Boolean).join(' · '), stato: 'ignoto' };
    const pezzi = r.gare.map((g) => {
      const t = turnoDi(r, g);
      const finita = !g.turni.length && (g.primo || g.classificati);          // gara pubblicata solo con la classifica
      const stato = t?.risultati || finita ? 'fatto' : t?.partenza ? 'partenza' : 'attesa';
      return { g, t, stato, rotta: `e/${ev.id}/g/${g.chiave}` + (t?.risultati ? `/t${t.n}` : t?.partenza ? `/p${t.n}` : finita ? '/c' : '') };
    });
    const singole = pezzi.filter((x) => !x.g.abb);
    const chiusa = pezzi.every((x) => x.stato === 'fatto') || (r.attese && singole.length === r.attese && singole.every((x) => x.stato === 'fatto'));
    const stato = chiusa ? 'fatto' : pezzi.some((x) => x.stato !== 'attesa') ? 'partenza' : 'attesa';
    const guida = chiusa ? (singole[0] || pezzi[0]) : pezzi.find((x) => x.stato !== 'fatto') || pezzi[0];   // dove porta la riga: alla prima gara ancora aperta
    const t = pezzi[0].t;
    const info = [t?.nome ? turno(t) : r.nomeTurno ? TURNO[r.nomeTurno] : '', r.piu && pezzi.length > 1 ? `${pezzi.length} categorie` : '', quanteBatterie(r.batterie)].filter(Boolean).join(' · ');
    return { n: r.n, nome: r.nome, info, stato, rotta: guida.rotta, chiave: guida.g.chiave, chiavi: pezzi.map((x) => x.g.chiave), turnoN: guida.t?.n };
  });
  const numerate = righe.filter((r) => r.n);
  const ultimaFatta = numerate.map((r) => r.stato).lastIndexOf('fatto');
  numerate.forEach((r, i) => { if (i < ultimaFatta && r.stato !== 'fatto') r.passata = true; });
  return { righe, numerate, giorno, prossime: numerate.slice(ultimaFatta + 1), fatte: numerate.filter((r) => r.stato === 'fatto').length };
}
const SPUNTA = '<svg class="spunta" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function rigaProgramma(r, ora = false) {
  if (r.titolo) return `<div class="prog-titolo">${esc(r.titolo)}</div>`;
  const lato = r.stato === 'fatto' ? `<span class="fatto">${SPUNTA}Risultati</span>` : r.stato === 'partenza' ? '<span class="pillola">Partenza</span>' : '';
  const dentro = `<span class="num">${r.n}</span><div class="corpo"><div class="nome">${esc(r.nome)}</div>${r.info ? `<div class="info">${esc(r.info)}</div>` : ''}</div>${lato}${r.rotta ? freccia : ''}`;
  const classe = `voce prog${ora ? ' ora' : ''}${r.stato === 'fatto' || r.passata ? ' passata' : ''}`;
  return r.rotta ? link(r.rotta, classe, dentro) : `<div class="${classe}">${dentro}</div>`;
}
const programmaAperto = new Set();
function programmaEvento(ev, inGara) {
  if (!ev.programma?.length) return { sopra: '', sotto: '' };
  const pr = leggiProgramma(ev);
  if (!pr.numerate.length) return { sopra: '', sotto: '' };
  const quante = pr.numerate.length;
  const diOggi = inGara && (!pr.giorno || pr.giorno === oggi());
  const giorno = pr.giorno ? gm(pr.giorno) : '';
  const tutto = `<details data-programma="${esc(ev.id)}"${programmaAperto.has(ev.id) ? ' open' : ''}><summary>Tutto il programma${giorno ? ` del ${giorno}` : ''}<span>${pr.fatte ? `${pr.fatte} su ${pr.numerate.length} con risultati` : `${pr.numerate.length} gare`}</span></summary><div class="lista">${pr.righe.map((r) => rigaProgramma(r, diOggi && r === pr.prossime[0])).join('')}</div></details>`;
  if (!diOggi) return { sopra: '', sotto: tutto, quante, giorno };
  const [adesso, ...poi] = pr.prossime;
  if (adesso && adesso.stato === 'ignoto') return { sopra: tutto, sotto: '', quante, giorno };   // riga che non so collegare a una gara: meglio nessuna stima che una sbagliata
  const sopra = adesso
    ? `<section class="in-pista"><div class="etichetta"><b><i class="punto"></i>Ora in pista</b><span>stimato dall'ultimo risultato</span></div><div class="lista">${rigaProgramma(adesso, true)}</div>
      ${poi.length ? `<div class="etichetta">A seguire</div><div class="lista">${poi.slice(0, 3).map((r) => rigaProgramma(r)).join('')}</div>` : ''}</section>`
    : `<div class="avviso"><span class="q">Fine</span><div>Programma di oggi completato: tutte le gare hanno i risultati.</div></div>`;
  return { sopra: sopra + tutto, sotto: '', quante, giorno };
}

const virgola = (n) => String(n).replace('.', ',');
async function vistaEvento(id) {
  const [ev, elenco] = await Promise.all([evento(id), eventi().catch(() => [])]);
  const e = ev.evento;
  const mancano = elenco.find((x) => x.id === id)?.pagineDaLeggere || 0;
  const cats = [...new Set(ev.gare.map((g) => g.categoria))];
  const scelta = filtri.get(id) || '';
  const gruppi = new Map();   // categoria -> (nome con il sesso -> gare): femmine e maschi affiancati
  for (const g of ev.gare) {
    if (scelta && g.categoria !== scelta) continue;
    if (!gruppi.has(g.categoria)) gruppi.set(g.categoria, new Map());
    const sessi = gruppi.get(g.categoria), chiave = categoria(g.categoria, g.sesso);
    if (!sessi.has(chiave)) sessi.set(chiave, []);
    sessi.get(chiave).push(g);
  }
  const recenti = (ev.recenti || []).map((f) => {
    if (/^cl_societa/.test(f)) return { nome: 'Classifica per società', info: '', rotta: `e/${id}/societa` };
    for (const g of ev.gare) {
      if (g.fileClassifica === f) return { nome: `${categoria(g.categoria, g.sesso)} · ${g.specialita}`, info: 'Classifica finale', rotta: `e/${id}/g/${g.chiave}/c` };
      for (const t of g.turni) {
        if (t.fileRisultati === f) return { nome: `${categoria(g.categoria, g.sesso)} · ${g.specialita}`, info: `${turno(t)}, risultati`, rotta: `e/${id}/g/${g.chiave}/t${t.n}` };
        if (t.filePartenza === f) return { nome: `${categoria(g.categoria, g.sesso)} · ${g.specialita}`, info: `${turno(t)}, ordine di partenza`, rotta: `e/${id}/g/${g.chiave}/p${t.n}` };
      }
    }
    return null;
  }).filter(Boolean);
  const vincitore = (g) => (g.primo ? `${ordinale(1, g.sesso)} ${g.primo.atleta ? nomeProprio(g.primo.atleta) : g.primo.societa}` : '');
  const stato = (g) => {
    if (g.primo) return vincitore(g);
    if (g.classificati) return 'Classifica finale';
    const fatto = [...g.turni].reverse().find((t) => t.risultati);
    if (fatto) return `${turno(fatto)}: risultati`;
    return g.turni.some((t) => t.partenza) ? 'Ordine di partenza' : 'In programma';
  };
  // a destra di ogni gara: il tempo (o i punti) di chi ha vinto, oppure a che punto è la gara
  const latoGara = (g) => {
    if (g.primo) { const v = g.primo.ms != null ? tempo(g.primo.ms) : typeof g.primo.valore === 'number' ? `${g.primo.valore} pt` : ''; return v ? `<div class="lato"><b class="verde">${esc(v)}</b></div>` : ''; }
    if (g.classificati) return '';
    if (g.turni.some((t) => t.risultati)) return '<span class="stato-gara corso">In corso</span>';
    return g.turni.some((t) => t.partenza) ? '<span class="stato-gara partenza">Partenza</span>' : '<span class="stato-gara">Da correre</span>';
  };
  const soc = ev.societa?.classifica || [];
  const inGara = inDiretta(ev.aggiornato) || (e.dal && oggi() >= e.dal && oggi() <= (e.al || e.dal));
  const programma = scelta ? { sopra: '', sotto: '' } : programmaEvento(ev, inGara);
  const miei = scelta ? '' : riquadroMiei(await mieiInEvento(ev).catch(() => null), 5);
  const scorciatoie = scelta ? '' : [
    soc.length ? link(`e/${id}/societa`, 'tessera', `<small>Classifica società</small><b>${esc(soc[0].societa)}</b><span>${inGara ? 'in testa' : 'prima'}${soc[0].punti != null ? ` con ${virgola(soc[0].punti)} punti` : ''} · ${soc.length} società</span>`) : '',
    programma.quante ? `<button type="button" class="tessera" data-apri-programma><small>Programma${programma.giorno ? ` del ${programma.giorno}` : ''}</small><b>${programma.quante} gare in ordine</b><span>${inGara ? 'cosa è stato corso e cosa manca' : 'con i risultati di ogni turno'}</span></button>` : '',
  ].filter(Boolean).join('');
  return `
    <header class="testata">
      <div class="riga-alta">${indietro('', 'Gare')}<span class="destra">${ev.aggiornato ? `<span class="pillola">Agg. ${quando(ev.aggiornato)}</span>` : ''}${torna('')}</span></div>
      <h1>${esc(titolo(e.nome))}</h1>
      <div class="sotto">${esc(nomeProprio(e.luogo))} · ${periodo(e.dal, e.al)}${e.organizzatore ? ' · ' + esc(e.organizzatore) : ''}</div>
    </header>
    ${mancano ? `<div class="avviso"><span class="nuovo">Lettura in corso</span><div>Mancano ancora ${mancano} pagine: tra un paio di minuti la gara sarà completa.</div></div>` : ''}
    ${programma.sopra}
    ${miei}
    ${scorciatoie ? `<div class="scorciatoie">${scorciatoie}</div>` : ''}
    <div class="filtri fissi" role="group" aria-label="Categoria">
      <button type="button" data-filtro="" aria-pressed="${!scelta}">Tutte</button>
      ${cats.map((c) => `<button type="button" data-filtro="${esc(c)}" aria-pressed="${scelta === c}">${esc(nomeProprio(c))}</button>`).join('')}
    </div>
    ${recenti.length && !scelta && inGara ? etichetta('Ultime stampe', inDiretta(ev.aggiornato) ? 'ultimi 5 minuti' : 'le più recenti') + `<div class="lista">${recenti.map((r) => link(r.rotta, 'voce', `<div class="corpo"><div class="nome">${esc(r.nome)}</div>${r.info ? `<div class="info">${esc(r.info)}</div>` : ''}</div>${inDiretta(ev.aggiornato) ? '<span class="nuovo">Nuovo</span>' : freccia}`)).join('')}</div>` : ''}
    <div class="categorie">${[...gruppi.values()].map((sessi) => `<div class="coppia">${[...sessi].map(([nome, gare]) => `<section class="scheda-cat">${etichetta(nome, `${gare.length} gare`)}<div class="lista">${gare.map((g) => link(`e/${id}/g/${g.chiave}`, 'voce', `
      <div class="corpo"><div class="nome">${esc(g.specialita)}</div><div class="info">${esc(stato(g))}</div></div>${latoGara(g)}${freccia}`)).join('')}</div></section>`).join('')}</div>`).join('')}</div>
    ${soc.length && !scelta ? etichetta('Classifica società', `${soc.length} società`) + `<div class="lista">${soc.slice(0, 5).map((s) => link(`s/${s.codiceSocieta}`, 'voce', `<span class="num${s.pos === 1 ? ' primo' : ''}">${s.pos}</span><div class="corpo"><div class="nome">${esc(s.societa)}</div></div><div class="lato"><b>${s.punti != null ? virgola(s.punti) : '–'}</b></div>`)).join('')}</div>${link(`e/${id}/societa`, 'indietro', 'Tutta la classifica')}` : ''}
    <p class="piccolo" id="controllo"></p>
    ${programma.sotto}`;
}

async function vistaSocietaEvento(id) {
  const ev = await evento(id);
  const soc = ev.societa?.classifica || [];
  return `
    <header class="testata"><div class="riga-alta">${indietro(`e/${id}`, titolo(ev.evento.nome))}${torna(`e/${id}`)}</div><h1>Classifica per società</h1><div class="sotto">${soc.length} società · valore ufficioso</div></header>
    <div class="lista">${soc.map((s) => link(`s/${s.codiceSocieta}`, 'voce', `<span class="num${s.pos === 1 ? ' primo' : ''}">${s.pos}</span><div class="corpo"><div class="nome">${esc(s.societa)}</div><div class="info">${esc(Object.entries(s.perCategoria || {}).map(([c, p]) => `${c} ${virgola(p)}`).join(' · '))}</div></div><div class="lato"><b>${s.punti != null ? virgola(s.punti) : '–'}</b></div>`)).join('')}</div>`;
}

function rigaAtleta(r, sinistra, lato, extra = '') {
  const nome = r.atleta ? nomeProprio(r.atleta) : r.societa;
  const info = r.atleta ? `${r.societa}${r.provincia ? ` (${r.provincia})` : ''}${r.pettorale != null ? ` · n. ${r.pettorale}` : ''}` : (r.pettorale != null ? `n. ${r.pettorale}` : '');
  const dentro = `<span class="num${sinistra === 1 ? ' primo' : ''}">${sinistra ?? ''}</span><div class="corpo"><div class="nome">${esc(nome)}</div><div class="info">${esc(info)}</div></div>${extra}<div class="lato">${lato}</div>`;
  return r.k ? link(`a/${r.k}`, 'voce', dentro) : `<div class="voce">${dentro}</div>`;
}

async function vistaGara(id, chiave, vista) {
  const [ev, g] = await Promise.all([evento(id), gara(id, chiave).catch(() => null)]);
  if (!g) return `<header class="testata">${indietro(`e/${id}`, 'Gara')}</header><p class="vuoto">Gara non trovata.</p>`;
  const ultimo = [...g.turni].reverse().find((t) => t.risultati);
  if (!vista) vista = g.classifica?.length ? 'c' : ultimo ? `t${ultimo.n}` : g.turni[0] ? `p${g.turni[0].n}` : 'c';
  const base = `e/${id}/g/${g.chiave}`;
  const schede = [
    ...g.turni.map((t) => ({ v: t.risultati ? `t${t.n}` : `p${t.n}`, nome: turno(t), n: t.n })),
    ...(g.classifica?.length ? [{ v: 'c', nome: 'Classifica' }] : []),
  ];
  const attiva = (s) => s.v === vista || (s.n != null && vista.slice(1) === String(s.n) && vista !== 'c');
  let corpo = '';
  if (vista === 'c') {
    const cronometrata = aTempo(g.classifica || []);
    const lato = (r) => { const x = esitoClassifica(g, r, cronometrata); return `<b${x.spento ? ' class="spento"' : ''}>${esc(x.testo)}</b>${x.nota ? `<small>${esc(x.nota)}</small>` : ''}${x.prima ? `<small>${esc(x.prima)}</small>` : ''}`; };
    corpo = `<div class="lista">${(g.classifica || []).map((r) => rigaAtleta(r, r.pos, lato(r))).join('')}</div>
      ${(g.noteClassifica || []).filter((n) => n.testo).map((n) => `<div class="nota">${esc(n.testo)}</div>`).join('')}`;
  } else {
    const t = g.turni.find((x) => String(x.n) === vista.slice(1));
    const partenza = vista[0] === 'p';
    const batterie = (partenza ? t?.partenza : t?.risultati) || [];
    const cronometrato = !partenza && aTempo(batterie.flatMap((b) => b.righe));
    const scambio = t?.partenza && t?.risultati ? link(`${base}/${partenza ? 't' : 'p'}${t.n}`, 'indietro', partenza ? 'Vedi i risultati' : 'Vedi l\'ordine di partenza') : '';
    const regola = t?.regola?.testo ? `<div class="avviso"><span class="q">Q</span><div>${esc(t.regola.testo)}.${!partenza && t.qualificazione ? (t.qualificazione.metodo === 'calcolato' ? ' Calcolato dall\'app: la bacheca qui non lo segna.' : ' Segnato dalla bacheca.') : ''}</div></div>` : '';
    corpo = regola + batterie.map((b) => `
      ${etichetta(b.n ? `Batteria ${b.n}` : partenza ? 'Ordine di partenza' : 'Risultati', partenza ? `${b.righe.length} al via` : b.tempoGara ? `tempo di gara ${b.tempoGara}` : '')}
      <div class="lista">${b.righe.map((r) => partenza ? rigaAtleta(r, '', '') : rigaAtleta(r, r.pos, cronometrato && r.pos != null && !prestazione(r) ? SENZA_TEMPO : `<b class="${r.qualificato ? 'verde' : ''}">${esc(prestazione(r))}</b>${r.punteggio != null ? `<small>${esc(r.punteggio)}</small>` : ''}`, r.qualificato ? '<span class="q">Q</span>' : '')).join('')}</div>
      ${(b.note || []).filter((n) => n.testo).map((n) => `<div class="nota">${esc(nomeProprio(n.testo).replace(/ N\. /, ' n. '))}</div>`).join('')}`).join('') + scambio;
    if (!batterie.length) corpo = '<p class="vuoto">Non ancora pubblicato.</p>' + scambio;
  }
  return `
    <header class="testata">
      <div class="riga-alta">${indietro(`e/${id}`, titolo(ev.evento.nome))}${torna(`e/${id}`)}</div>
      <h1>${esc(categoria(g.categoria, g.sesso))} · ${esc(g.specialita)}</h1>
    </header>
    <div class="schede" role="tablist">${schede.map((s) => `<button type="button" role="tab" data-vista="${base}/${s.v}" aria-selected="${attiva(s)}">${esc(s.nome)}</button>`).join('')}</div>
    ${corpo}`;
}

function latoAtleta(g, cl) {
  if (!cl) return '';
  const x = esitoClassifica(g, cl, aTempo(g.classifica || []));
  if (cl.pos == null) return `<b class="spento">${esc(x.testo || '–')}</b>`;
  const sotto = [x.spento ? x.nota : x.testo, `su ${classificati(g)}`].filter(Boolean).join(' · ');
  return `<b>${ordinale(cl.pos, g.sesso)}</b><small>${esc(sotto)}</small>`;
}

async function vistaAtleta(k) {
  const a = (await atleti()).find((x) => x.k === k);
  if (!a) return `<header class="testata">${indietro('cerca', 'Cerca')}</header><p class="vuoto">Atleta non trovato.</p>`;
  const elenco = (await eventi()).filter((e) => a.gare[e.id]);
  const pieni = await Promise.all(elenco.map((e) => Promise.all(a.gare[e.id].map((c) => gara(e.id, c).catch(() => null))).then((x) => ({ id: e.id, gare: x.filter(Boolean) }))));
  const gruppi = [];
  let migliore = null, nGare = 0;
  const perSpecialita = new Map();
  pieni.forEach((ev, i) => {
    const righe = [];
    for (const g of ev.gare) {
      const cl = (g.classifica || []).find((r) => r.k === k);
      const turni = [];
      for (const t of g.turni) for (const b of t.risultati || []) { const r = b.righe.find((x) => x.k === k); if (r) turni.push({ t, b, r }); }
      const alVia = g.turni.some((t) => (t.partenza || []).some((b) => b.righe.some((x) => x.k === k)));
      if (!cl && !turni.length && !alVia) continue;
      nGare++;
      if (cl?.pos != null && (migliore == null || cl.pos < migliore.pos)) migliore = { pos: cl.pos, sesso: g.sesso };
      if (cl?.ms != null) { if (!perSpecialita.has(g.specialita)) perSpecialita.set(g.specialita, []); perSpecialita.get(g.specialita).push({ e: elenco[i], cl, g }); }
      const passi = turni.map(({ t, b, r }) => `${turno(t)} ${prestazione(r) || '–'}${r.pos != null && t.risultati.length > 1 ? ` (${ordinale(r.pos, g.sesso)} batt. ${b.n})` : ''}`).join(' · ');
      righe.push(link(`e/${ev.id}/g/${g.chiave}`, 'voce', `
        <div class="corpo"><div class="nome">${esc(g.specialita)}</div><div class="info">${esc(passi || (alVia ? 'Iscritto' : ''))}</div></div>
        <div class="lato">${latoAtleta(g, cl)}</div>`));
    }
    if (righe.length) gruppi.push(link(`e/${ev.id}`, 'etichetta', `${esc(nomeProprio(elenco[i].luogo))} · ${periodo(elenco[i].dal, elenco[i].al)}<span>vedi la gara</span>`) + `<div class="lista">${righe.join('')}</div>`);
  });
  const confronti = [...perSpecialita].filter(([, v]) => v.length > 1).map(([nome, v]) => {
    v.sort((x, y) => (x.e.dal < y.e.dal ? -1 : 1));
    const max = Math.max(...v.map((x) => x.cl.ms));
    const delta = (v[v.length - 1].cl.ms - v[0].cl.ms) / 1000;
    return `<div class="carta"><div class="alto"><strong>${esc(nome)}</strong><strong class="${delta <= 0 ? 'verde' : ''}">${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(1).replace('.', ',')} s</strong></div>
      <div class="barre">${v.map((x, i) => `<div><div class="capo"><span>${esc(nomeProprio(x.e.luogo))} · ${gm(x.e.dal)}</span><span>${ordinale(x.cl.pos, x.g.sesso)} su ${classificati(x.g)}</span></div><div class="barra-t${i === v.length - 1 ? ' ultima' : ''}" style="width:${Math.round((x.cl.ms / max) * 100)}%">${tempo(x.cl.ms)}</div></div>`).join('')}</div>
      <div class="piccolo">Piste diverse: il confronto dei tempi è indicativo.</div></div>`;
  });
  return `
    <header class="testata">
      <div class="riga-alta">${indietro('cerca', 'Cerca')}${torna('cerca')}</div>
      <h1>${esc(nomeProprio(a.nome))}</h1>
      <div class="sotto">${esc(nomeProprio(a.categorie))} · ${link(`s/${a.codice}`, 'verde', esc(a.societa) + (a.provincia ? ` (${esc(a.provincia)})` : ''))}</div>
      <div>${stella('atleti', a.k)}</div>
    </header>
    <div class="riquadri"><div><b>${nGare}</b><span>gare</span></div><div><b>${gruppi.length}</b><span>${gruppi.length === 1 ? 'manifestazione' : 'manifestazioni'}</span></div><div><b class="verde">${migliore ? ordinale(migliore.pos, migliore.sesso) : '–'}</b><span>miglior posto</span></div></div>
    ${confronti.length ? etichetta('Stessa specialità nel tempo') + confronti.join('') : ''}
    ${gruppi.join('')}`;
}

async function vistaSocieta(codice) {
  const tutti = (await atleti()).filter((a) => String(a.codice) === String(codice));
  if (!tutti.length) return `<header class="testata">${indietro('cerca', 'Cerca')}</header><p class="vuoto">Società non trovata.</p>`;
  const ids = new Set(tutti.flatMap((a) => a.eventi));
  const elenco = (await eventi()).filter((e) => ids.has(e.id));
  const pieni = await Promise.all(elenco.map((e) => evento(e.id)));
  const piazzamenti = pieni.map((ev, i) => {
    const cl = ev.societa?.classifica || [];
    const s = cl.find((x) => String(x.codiceSocieta) === String(codice));
    return link(`e/${ev.id}/societa`, 'voce', `<span class="giorno passato">${periodo(elenco[i].dal, elenco[i].al, false)}</span><div class="corpo"><div class="nome">${esc(titolo(elenco[i].nome))}</div><div class="info">${esc(nomeProprio(elenco[i].luogo))}</div></div><div class="lato"><b>${s ? `${s.pos}ª su ${cl.length}` : '–'}</b><small>${s && s.punti != null ? virgola(s.punti) + ' punti' : ''}</small></div>`);
  });
  return `
    <header class="testata"><div class="riga-alta">${indietro('cerca', 'Cerca')}${torna('cerca')}</div><h1>${esc(tutti[0].societa)}</h1><div class="sotto">${tutti[0].provincia ? esc(tutti[0].provincia) + ' · ' : ''}codice ${esc(codice)} · ${tutti.length} atleti in archivio</div><div>${stella('societa', codice)}</div></header>
    ${etichetta('Classifiche società')}<div class="lista">${piazzamenti.join('')}</div>
    ${etichetta('Atleti', String(tutti.length))}<div class="lista">${tutti.map((a) => link(`a/${a.k}`, 'voce', `<div class="corpo"><div class="nome">${esc(nomeProprio(a.nome))}</div><div class="info">${esc(nomeProprio(a.categorie))}</div></div>${freccia}`)).join('')}</div>`;
}

const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
async function vistaCalendario() {
  const [cal, ev] = await Promise.all([calendario(), eventi().catch(() => [])]);
  const future = cal.filter((c) => c.al >= oggi()), passate = cal.filter((c) => c.al < oggi()).reverse();
  const perMese = new Map();
  for (const c of future) { const m = c.dal.slice(0, 7); if (!perMese.has(m)) perMese.set(m, []); perMese.get(m).push(c); }
  const voce = (c, passata) => {
    const salvata = passata ? ev.find((e) => e.dal === c.dal && nomeProprio(e.luogo).toLowerCase() === nomeProprio(c.luogo || '').toLowerCase()) : null;
    const dentro = `<span class="giorno${passata ? ' passato' : ''}">${periodo(c.dal, c.al, false)}</span><div class="corpo"><div class="nome">${esc(titolo(c.nome))}</div><div class="info">${esc(c.luogo ? nomeProprio(c.luogo) : 'luogo da definire')}${c.nota ? ' · ' + esc(c.nota) : ''}${salvata ? ' · risultati disponibili' : ''}</div></div>${salvata ? freccia : ''}`;
    return salvata ? link(`e/${salvata.id}`, 'voce', dentro) : `<div class="voce">${dentro}</div>`;
  };
  return `
    <header class="testata"><div class="riga-alta">${indietro('', 'Gare')}${torna('')}</div><h1>Calendario</h1><div class="sotto">Stagione ${stagioneDi()} · ${future.length} gare in programma</div></header>
    ${[...perMese].map(([m, gare]) => etichetta(`${MESI[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`, `${gare.length} ${gare.length === 1 ? 'gara' : 'gare'}`) + `<div class="lista">${gare.map((c) => voce(c, false)).join('')}</div>`).join('') || '<p class="vuoto">Nessuna gara in programma.</p>'}
    ${passate.length ? etichetta('Già disputate', String(passate.length)) + `<div class="lista">${passate.map((c) => voce(c, true)).join('')}</div>` : ''}
    <p class="piccolo">Dal calendario gare e dal calendario eventi della federazione, riletti una volta al giorno.</p>`;
}

async function vistaArchivio() {
  const ev = await eventi();
  const stagioni = [...new Set(ev.map((e) => e.stagione))];
  const scelta = filtri.get('archivio') || stagioni[0];
  return `
    <header class="testata"><h1>Archivio</h1><div class="sotto">${ev.length} gare salvate</div></header>
    <div class="filtri" role="group" aria-label="Stagione">${stagioni.map((s) => `<button type="button" data-filtro="${esc(s)}" aria-pressed="${s === scelta}">${esc(s)}</button>`).join('')}</div>
    ${ev.filter((e) => e.stagione === scelta).map((e) => cartaEvento(e)).join('')}
    <p class="piccolo">Nell'archivio federale restano solo le classifiche finali. Batterie e turni si conservano solo se l'app li salva finché la bacheca è online.</p>`;
}

async function vistaComunicati() {
  const tutti = await comunicati();
  const anni = [...new Set(tutti.map((c) => c.anno))].sort((a, b) => b - a);
  const scelto = Number(filtri.get('comunicati')) || anni[0];
  const lista = tutti.filter((c) => c.anno === scelto);
  const mesi = new Map();
  for (const c of lista) { const m = c.data ? c.data.slice(0, 7) : ''; if (!mesi.has(m)) mesi.set(m, []); mesi.get(m).push(c); }
  return `
    <header class="testata"><div class="riga-alta">${indietro('', 'Gare')}${torna('')}</div><h1>Comunicati ufficiali</h1><div class="sotto">Federazione Italiana Sport Rotellistici · pattinaggio corsa${lista.length ? ` · ${lista.length} nel ${scelto}` : ''}</div></header>
    ${anni.length > 1 ? `<div class="filtri" role="group" aria-label="Anno">${anni.map((a) => `<button type="button" data-filtro="${a}" aria-pressed="${a === scelto}">${a}</button>`).join('')}</div>` : ''}
    ${lista.length ? `<div class="cerca">${lente}<label for="filtro-comunicati" hidden>Cerca nei comunicati</label><input id="filtro-comunicati" type="search" autocomplete="off" placeholder="Cerca nei comunicati: ranking, Pescara, raduno…"></div>` : '<p class="vuoto">Nessun comunicato da mostrare in questo momento.</p>'}
    ${[...mesi].map(([m, righe]) => `<section class="mese-comunicati">${etichetta(m ? `${MESI_NOMI[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : 'Senza data', String(righe.length))}<div class="lista">${righe.map(rigaComunicato).join('')}</div></section>`).join('')}
    <p class="vuoto" id="nessun-comunicato" hidden>Nessun comunicato con queste parole.</p>
    <p class="piccolo">Elenco preso dalla pagina dei comunicati ufficiali della federazione e riletto ogni 4 ore. I documenti si aprono dal sito fisr.it.</p>`;
}

// ---------- navigazione ----------
let rotta = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
let giro = 0;

const storia = [];
function vai(nuova) {
  if (nuova !== rotta) storia.push(rotta);
  rotta = nuova;
  try { const h = '#/' + nuova; if (location.hash !== h) location.hash = h; } catch { /* in anteprima l'indirizzo può non cambiare */ }
  disegna(true);
}

async function disegna(inAlto = false, silenzioso = false) {
  const mio = ++giro;
  const p = rotta.split('/');
  try {
    let html;
    if (p[0] === 'e' && p[2] === 'g') html = await vistaGara(p[1], p[3], p[4]);
    else if (p[0] === 'e' && p[2] === 'societa') html = await vistaSocietaEvento(p[1]);
    else if (p[0] === 'e' && p[1]) html = await vistaEvento(p[1]);
    else if (p[0] === 'a' && p[1]) html = await vistaAtleta(p[1]);
    else if (p[0] === 's' && p[1]) html = await vistaSocieta(p[1]);
    else if (p[0] === 'archivio') html = await vistaArchivio();
    else if (p[0] === 'miei') html = await vistaMiei();
    else if (p[0] === 'calendario') html = await vistaCalendario();
    else if (p[0] === 'comunicati') html = await vistaComunicati();
    else if (p[0] === 'cerca') html = await vistaCerca();
    else html = await vistaGare();
    if (mio !== giro) return;
    app.innerHTML = html;
    try { if (!silenzioso) animaPagina(); else { riempiControllo(); const palco = document.getElementById('palco'); if (palco) riempiPalco(palco); const tela = document.getElementById('pista'); if (tela) avviaPista(tela); } } catch { /* le animazioni non devono mai fermare la pagina */ }
  } catch (e) {
    if (mio !== giro) return;
    app.innerHTML = `<header class="testata">${indietro('', 'Gare')}</header><p class="vuoto">Non riesco a caricare questi dati. Controlla la connessione e riprova.</p><p class="piccolo">${esc(e.message)}</p>`;
  }
  const scheda = !p[0] || p[0] === 'e' || p[0] === 'calendario' || p[0] === 'comunicati' ? 'gare' : p[0] === 'archivio' ? 'archivio' : p[0] === 'miei' ? 'miei' : 'cerca';
  const senzaRete = document.getElementById('senza-rete');
  if (senzaRete) senzaRete.hidden = !daCopia;
  document.querySelectorAll('.barra a').forEach((a) => a.classList.toggle('attiva', a.dataset.tab === scheda));
  if (inAlto) window.scrollTo(0, 0);
  if (document.getElementById('q') && cercato) aggiornaCerca();
  if (p[0] === 'cerca') document.getElementById('q')?.focus();
}

async function aggiornaCerca() {
  const esiti = document.getElementById('esiti'), sezioni = document.getElementById('sezioni');
  if (!esiti) return;
  const q = cercato;
  const html = await esitiCerca(q).catch(() => '<p class="vuoto">Ricerca non disponibile.</p>');
  if (q !== cercato) return;
  esiti.innerHTML = html;
  if (sezioni) sezioni.hidden = Boolean(html);
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-r]');
  if (a) { e.preventDefault(); vai(a.dataset.r); return; }
  const s = e.target.closest('button[data-segui]');
  if (s) {
    const [tipo, ...resto] = s.dataset.segui.split(':'); const chi = resto.join(':');
    if (!preferiti[tipo]) return;
    const i = preferiti[tipo].indexOf(chi);
    if (i >= 0) preferiti[tipo].splice(i, 1); else preferiti[tipo].push(chi);
    salvaPreferiti(); disegna(false, true); return;
  }
  if (e.target.closest('#aggiorna button')) { aggiornaApp(); return; }
  if (e.target.closest('[data-apri-programma]')) { const d = document.querySelector('details[data-programma]'); if (d) { d.open = true; d.scrollIntoView({ behavior: fermo() ? 'auto' : 'smooth', block: 'start' }); } return; }
  const b = e.target.closest('button[data-torna]');
  if (b) {
    if (!storia.length) { vai(b.dataset.torna); storia.length = 0; return; }
    const prima = rotta, meta = storia[storia.length - 1];
    try { history.back(); } catch { /* in anteprima la cronologia può mancare */ }
    setTimeout(() => { if (rotta === prima) { storia.pop(); rotta = meta; try { history.replaceState(null, '', '#/' + meta); } catch { /* vedi sopra */ } disegna(true); } }, 350);
    return;
  }
  const f = e.target.closest('button[data-filtro]');
  if (f) { const [capo, sotto] = rotta.split('/'); filtri.set(capo === 'archivio' || capo === 'comunicati' ? capo : sotto, f.dataset.filtro); disegna(); return; }
  const v = e.target.closest('button[data-vista]');
  if (v) { rotta = v.dataset.vista; try { history.replaceState(null, '', '#/' + rotta); } catch { /* vedi sopra */ } disegna(); }
});
// il programma aperto resta aperto anche quando la pagina si aggiorna da sola
document.addEventListener('toggle', (e) => { const d = e.target; if (d?.dataset?.programma) { if (d.open) programmaAperto.add(d.dataset.programma); else programmaAperto.delete(d.dataset.programma); } }, true);
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { cercato = e.target.value; aggiornaCerca(); }
  if (e.target.id === 'filtro-comunicati') {
    // filtro sul posto: restano le righe che contengono tutte le parole scritte
    const parole = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    let visibili = 0;
    for (const sez of document.querySelectorAll('.mese-comunicati')) {
      let n = 0;
      for (const r of sez.querySelectorAll('.comunicato')) { const si = parole.every((p) => r.dataset.testo.includes(p)); r.hidden = !si; if (si) n++; }
      sez.hidden = !n; visibili += n;
    }
    const vuoto = document.getElementById('nessun-comunicato'); if (vuoto) vuoto.hidden = visibili > 0;
  }
});
window.addEventListener('hashchange', () => {
  const r = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
  if (r !== rotta) { if (storia[storia.length - 1] === r) storia.pop(); else storia.push(rotta); rotta = r; disegna(true); }
});

disegna();

// Durante una gara in diretta la pagina si aggiorna da sola ogni 20 secondi: scarica l'indice e, solo se è cambiata, la specialità aperta.
setInterval(async () => {
  if (document.hidden || cercato) return;
  const p = rotta.split('/');
  if (p[0] && p[0] !== 'e' && p[0] !== 'miei') return;
  const ev = await eventi().catch(() => []);
  const interessa = p[0] === 'e' ? ev.find((e) => e.id === p[1]) : ev[0];
  if (interessa && interessa.vivo && (inDiretta(interessa.aggiornato) || interessa.pagineDaLeggere > 0)) disegna(false, true);
}, 20000);

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// ---------- versione nuova dell'app ----------
// Netlify, quando costruisce il sito, scrive qui e in versione.json la stessa sigla (scripts/versione.mjs).
// Se il sito ne ha una diversa da quella in uso, compare l'avviso "Aggiorna".
const VERSIONE = '__VERSIONE__';
async function controllaVersione() {
  if (VERSIONE.startsWith('__') || document.getElementById('aggiorna')) return;
  try {
    const r = await fetch('versione.json', { cache: 'no-store' });
    if (!r.ok || r.headers.get('x-neos-copia')) return;
    const { v } = await r.json();
    if (!v || v === VERSIONE) return;
    const avviso = document.createElement('div');
    avviso.id = 'aggiorna'; avviso.className = 'aggiorna'; avviso.setAttribute('role', 'status');
    avviso.innerHTML = '<span>È uscita una versione nuova dell\'app.</span><button type="button">Aggiorna</button>';
    document.querySelector('.guscio')?.insertBefore(avviso, document.querySelector('.barra'));
  } catch { /* senza rete si riprova più tardi */ }
}
async function aggiornaApp() {
  // via le copie dell'app salvate sul telefono (i dati delle gare restano), poi si ricarica dalla rete
  try {
    for (const k of (await caches.keys()).filter((x) => x.startsWith('neos-skate-'))) {
      const c = await caches.open(k);
      for (const richiesta of await c.keys()) { const percorso = new URL(richiesta.url).pathname; if (!percorso.startsWith('/api/') && !percorso.startsWith('/dati/')) await c.delete(richiesta); }
    }
    await (await navigator.serviceWorker?.getRegistration())?.update();
  } catch { /* si ricarica comunque */ }
  location.reload();
}
setTimeout(controllaVersione, 3000);
setInterval(controllaVersione, 10 * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) controllaVersione(); });
