// Prova il giro di aggiornamento senza toccare internet: una finta federazione serve le bacheche salvate.
//   node scripts/prova-aggiornamento.mjs archivio
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { aggiorna } from '../lib/aggiornamento.js';
import { ELENCO, CALENDARIO_FISR, EVENTI_FISR, COMUNICATI_FISR } from '../lib/federazione.js';

const radice = process.argv[2] || 'archivio';
const cartelle = Object.fromEntries(readdirSync(radice, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => [d.name.split('_').pop(), join(radice, d.name)]));
const base = (seg) => `https://attivita.rollergames.it/corsa/bacheca_virtuale/segretari/${seg}/`;

// --- finta federazione ---
const inElenco = { 2027: [], 2026: [] };            // bacheche elencate per stagione
const ritocchi = {};                                // pagine modificate durante la prova
let richieste = [];
let garaNuova = false;                              // una gara aggiunta più tardi al calendario federale
let anno2027 = false;                               // la federazione apre l'elenco dei comunicati 2027
// pagine dei comunicati, con lo stesso HTML del sito federale (Phoca Download)
const annoComunicati = (href, anno, n) => `<div class="pd-subcategory" data-com="equalizer" data-equalizer-id="comi_nome" data-equalizer-start="m2" data-equalizer-end="none">\n<a href="${href}">${anno}</a> <small>(${n})</small>\n</div>\n`;
const comunicato = (cat, id, titolo, data) => `<div class="pd-filebox">\n<div class="pd-filenamebox">\n<div class="pd-filename"><div class="pd-document16" style="background: url('https://www.fisr.it/media/com_phocadownload/images/mime/16/icon-pdf.png') 0 center no-repeat;"><div class="pd-float" data-com="equalizer" data-equalizer-id="comi_nome" data-equalizer-start="m2" data-equalizer-end="none"><a class="" href="/corsa/comunicati-ufficiali/category/${cat}.html?download=${id}">${titolo}</a></div></div></div>\n<span>${data}</span>\n</div>\n<div class="pd-buttons"><div class="pd-button-download"><a class="btn btn-success" href="/corsa/comunicati-ufficiali/category/${cat}.html?download=${id}">Download</a></div></div>\n<div class="pd-cb"></div>\n</div>\n`;
const leggiFile = (seg, f) => ritocchi[`${seg}/${f}`] ?? readFileSync(f === 'index.php' ? join(cartelle[seg], 'index.html') : join(cartelle[seg], 'pagine', f), 'utf8');
async function scarica(url, { corpo } = {}) {
  richieste.push(url + (corpo ? ' ' + corpo : ''));
  if (url === CALENDARIO_FISR) {
    const riga = (d, n, l) => `<tr> <td align="center">${d}</td> <td>${n}</td> <td>${l}</td> <td>ORG</td> <td></td> </tr>`;
    return `<div class="title"> Calendario 2026/27</div> <div id="t_mese_2612"><table><tr class="table_header"> <td>Data</td> <td>Evento</td> <td>localita'</td> </tr>${riga('08/12', '49° GRAN PREMIO INDOOR CITT\u00c3\u00a0 DI IMOLA', 'IMOLA')}${garaNuova ? riga('12-13/12', 'TROFEO DI PROVA<br><i>Attivita\' non ancora autorizzata</i>', 'Fabriano (AN)') : ''}</table></div>`;
  }
  if (url.startsWith(EVENTI_FISR)) {
    const scheda = (g1, m1, g2, m2, t) => `<div class="eve_card"> <div class="data"> <a href="x"> <span class="giorno">${g1}</span> <span class="mese">${m1}</span> </a> </div> <div class="data fine"> <a href="x"> <span class="giorno">${g2}</span> <span class="mese">${m2}</span> </a> </div> <h3> <a href="/corsa/calendario-eventi/event/1.html">${t}</a> </h3> </div>`;
    return url.includes('start=10') ? scheda(18, 'Lug', 25, 'Lug', 'Campionati Europei cat. A/J/S') : scheda(19, 'Feb', 21, 'Feb', 'Campionato Italiano Indoor cat. R') + scheda(26, 'Mag', 29, 'Mag', 'Campionato Italiano pista cat. A/J/S') + '<a href="/corsa/calendario-eventi.html?start=10">2</a>';
  }
  if (url === COMUNICATI_FISR) return `<div id="phoca-dl-category-box" class="pd-category-view"><div class="pd-category">\n<h3 class="pd-ctitle">Corsa</h3>\n${anno2027 ? annoComunicati('/corsa/comunicati-ufficiali/category/640-2027.html', 2027, 1) : ''}${annoComunicati('/corsa/comunicati-ufficiali/category/601-2026.html', 2026, 3)}${annoComunicati('/corsa/comunicati-ufficiali/category/565-2025.html', 2025, 51)}</div></div>`;
  if (url === 'https://www.fisr.it/corsa/comunicati-ufficiali/category/601-2026.html') return '<h3 class="pd-ctitle">2026</h3>\n'
    + comunicato('601-2026', '13665:cu-50-next-generation-stage-tecnico-pattinaggio-corsa-cat-r-r12-elmas-ca-19-dicembre-2026', 'CU 50 NEW GENERATION - STAGE TECNICO PATTINAGGIO CORSA  - CAT- R - R12 - ELMAS (CA) 19 DICEMBRE 2026', '01 Dicembre 2026')
    + comunicato('601-2026', '13601:cu-47cu-47-caff-centro-nord-italia-cant%C3%B9-co-12-dicembre-2026', 'CU 47 CAFF Centro Nord Italia - Cantù (CO) 12 Dicembre 2026', '18 Novembre 2026')
    + comunicato('601-2026', '12617:cu-01-campionato-italiano-indoor-cat-r-trofeo-skate-italia-cat-r12', 'CU 01 Campionato Italiano Indoor cat. R - Trofeo Skate Italia Cat.R12 -Pescara 20 -22 febbraio 2026', '09 Gennaio 2026');
  if (url === 'https://www.fisr.it/corsa/comunicati-ufficiali/category/640-2027.html') return comunicato('640-2027', '13700:cu-01-calendario-2027', 'CU 01 Calendario attività 2027', '04 Gennaio 2027');
  if (url === ELENCO) {
    const anno = Number(corpo.split('=')[1]);
    const voci = (inElenco[anno] || []).map((seg) => { const t = leggiFile(seg, 'index.php').match(/<h3><center>([\s\S]*?)<\/center>/)[1]; return `<br><b> ${t} <a href="https://attivita.rollergames.it/media/../corsa/bacheca_virtuale/segretari/${seg}/index.php"><img src="files/fr_dx_blue.gif"></a></b><br>`; });
    return `<html><body>Risultati corsa ${voci.length ? '<div class="title"> Bacheche virtuali</div>' + voci.join('') : ''}</body></html>`;
  }
  const m = url.match(/segretari\/(\d+)\/(?:index\.php|show\.php\?fn=(.+))$/);
  if (!m) throw new Error('indirizzo inatteso ' + url);
  return leggiFile(m[1], m[2] ? decodeURIComponent(m[2]) : 'index.php');
}

// --- magazzino in memoria ---
const deposito = new Map();
const magazzino = { leggi: async (k) => (deposito.has(k) ? JSON.parse(deposito.get(k)) : null), scrivi: async (k, v) => { deposito.set(k, JSON.stringify(v)); } };

let guasti = 0;
const attesi = (cosa, vero) => { console.log(`   ${vero ? 'ok ' : 'NO '} ${cosa}`); if (!vero) guasti++; };
const T0 = Date.parse('2026-11-29T20:00:00+01:00');
async function giro(minuti, titolo) {
  richieste = [];
  const r = await aggiorna({ magazzino, scarica, adesso: T0 + minuti * 60000 });
  const quando = new Date(T0 + minuti * 60000).toLocaleString('it-IT', { timeZone: 'Europe/Rome', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  if (r.saltato) { console.log(`\n${quando} · ${titolo}\n   salta il giro (${r.modo}, un controllo ogni ${r.ogniMinuti} min) · richieste ${richieste.length}`); return r; }
  console.log(`\n${quando} · ${titolo}\n   ${r.modo} · richieste ${richieste.length} · pagine lette ${r.pagineLette} · gare ${JSON.stringify(r.gareAggiornate)}${r.errori.length ? ' · ERRORI ' + r.errori.join('; ') : ''}`);
  if (r.errori.length) guasti++;
  return r;
}

inElenco[2026] = ['408378'];
let r = await giro(0, 'Pescara compare nell\'elenco federale');
attesi('legge il primo lotto di 90 pagine', r.pagineLette === 90);
r = await giro(1, 'continua');
r = await giro(2, 'continua');
const ev = await magazzino.leggi('dati/evento-2026-11-28-pescara-408378');
const statico = JSON.parse(readFileSync('sito/dati/evento-2026-11-28-pescara-408378.json', 'utf8'));
attesi('dopo tre giri ha tutte le 241 pagine', r.gareAggiornate[0]?.daLeggere === 0);
attesi('l\'indice è identico a quello costruito dall\'archivio', JSON.stringify(ev) === JSON.stringify(statico));
const g26 = await magazzino.leggi('dati/gara-2026-11-28-pescara-408378-26');
attesi('ogni specialità ha il suo file, identico a quello dell\'archivio', JSON.stringify(g26) === readFileSync('sito/dati/gara-2026-11-28-pescara-408378-26.json', 'utf8') && [...deposito.keys()].filter((k) => k.startsWith('dati/gara-')).length === 56);

r = await giro(3, 'gara ancora "calda", nessuna novità');
attesi('guarda solo l\'indice, nessuna pagina', richieste.length === 1 && r.pagineLette === 0);
const cal = await magazzino.leggi('dati/calendario');
attesi('ha letto il calendario gare e riparato le lettere accentate', cal?.[0]?.dal === '2026-12-08' && cal[0].nome.includes('CITTà'));
attesi('ha aggiunto gli eventi federali delle due pagine, con l\'anno giusto', cal?.length === 4 && cal[1].dal === '2027-02-19' && cal[1].al === '2027-02-21' && cal[3].dal === '2027-07-18');

// una stampa nuova: cambia l'ora nell'indice, stella sulla pagina, risultato corretto
const indice = leggiFile('408378', 'index.php');
ritocchi['408378/index.php'] = indice.replaceAll('Aggiornamento del 29/11/26 19:59', 'Aggiornamento del 29/11/26 20:04').replace('<a href="show.php?fn=1_2_R.htm">FINALE - risultati</a> ', '<a href="show.php?fn=1_2_R.htm">FINALE - risultati</a> <img src="star.gif">');
ritocchi['408378/1_2_R.htm'] = leggiFile('408378', '1_2_R.htm').replace('40.926', '40.900');
r = await giro(5, 'esce una stampa corretta (finale Seniores F 500 m)');
const dopo = await magazzino.leggi('dati/evento-2026-11-28-pescara-408378');
const finale = (await magazzino.leggi('dati/gara-2026-11-28-pescara-408378-1')).turni[1].risultati[0].righe[0];
attesi('riscrive solo le specialità cambiate (4 su 56)', r.gareAggiornate[0]?.specialitaScritte <= 4 && r.gareAggiornate[0]?.specialitaScritte >= 1);
attesi('rilegge solo le 4 pagine con la stella (3 già segnate dalla bacheca + quella nuova)', r.pagineLette === 4);
attesi('il tempo corretto è arrivato nei dati (40.900)', finale.ms === 40900);
attesi('l\'ora di aggiornamento è quella nuova', dopo.aggiornato === '2026-11-29T20:04');

inElenco[2027] = ['173602'];
r = await giro(10, 'compare una seconda bacheca (Imola)');
const eventi = await magazzino.leggi('dati/eventi');
const atleti = await magazzino.leggi('dati/atleti');
attesi('le gare salvate sono due', eventi.length === 2 && eventi[0].id.includes('pescara'));
attesi('gli atleti in archivio sono 743', atleti.length === 743);
attesi('chi ha corso in tutte e due le gare le ha entrambe', atleti.some((a) => Object.keys(a[6]).length === 2));

r = await giro(41, 'rilettura completa di sicurezza dopo mezz\'ora');
attesi('rimette in coda tutta la gara cambiata', r.pagineLette === 90);
await giro(42, 'continua'); r = await giro(43, 'continua');
r = await giro(120, 'due ore dopo, gare finite');
attesi('a gare finite legge solo l\'elenco federale (2 richieste)', richieste.length === 2 && r.pagineLette === 0);

// --- il ritmo tra una gara e l'altra ---
const LUN = 14 * 60;                       // lunedì 30/11 alle 10:00
r = await giro(LUN, 'lunedì mattina, nessuna gara');
attesi('in riposo lavora (un controllo ogni 4 ore)', !r.saltato && r.modo === 'riposo' && r.ogniMinuti === 240);
r = await giro(LUN + 1, 'un minuto dopo');
attesi('salta il giro senza fare richieste', r.saltato === true && richieste.length === 0);
r = await giro(LUN + 180, 'tre ore dopo');
attesi('salta ancora', r.saltato === true && richieste.length === 0);
r = await giro(LUN + 240, 'quattro ore dopo');
const com = await magazzino.leggi('dati/comunicati');
attesi('ha letto i comunicati 2026 della federazione (non gli anni prima)', Object.keys(com?.anni || {}).join() === '2026' && com.anni[2026].length === 3);
attesi('numero, titolo, data e indirizzo del comunicato sono giusti', com?.anni[2026][0].numero === 50 && com.anni[2026][0].titolo.startsWith('NEW GENERATION - STAGE TECNICO') && com.anni[2026][0].data === '2026-12-01' && com.anni[2026][0].indirizzo === 'https://www.fisr.it/corsa/comunicati-ufficiali/category/601-2026.html?download=13665:cu-50-next-generation-stage-tecnico-pattinaggio-corsa-cat-r-r12-elmas-ca-19-dicembre-2026' && com.anni[2026][1].titolo === 'CAFF Centro Nord Italia - Cantù (CO) 12 Dicembre 2026' && com.anni[2026][2].data === '2026-01-09');
attesi('li rilegge ogni 4 ore con due sole richieste (elenco degli anni e 2026)', richieste.filter((u) => u.includes('comunicati-ufficiali')).length === 2);

attesi('lavora di nuovo', !r.saltato);
const SAB = 6 * 24 * 60 - 5 * 60;          // sabato 5/12 alle 15:00
r = await giro(SAB, 'sabato pomeriggio senza gare note');
attesi('anche nel fine settimana senza gare controlla ogni 4 ore', !r.saltato && r.modo === 'riposo' && r.ogniMinuti === 240);
r = await giro(SAB + 10, 'dieci minuti dopo'); attesi('salta', r.saltato === true);
garaNuova = true;
r = await giro(SAB + 24 * 60, 'domenica: la federazione ha aggiunto una gara per il 12-13 dicembre');
attesi('rilegge il calendario una volta al giorno e trova la gara nuova', r.calendario === 5);
const IMOLA = 8 * 24 * 60 + 12 * 60;       // martedì 8/12 alle 08:00, gara in calendario
r = await giro(IMOLA, 'giorno di gara in calendario (Imola, 8 dicembre)');
attesi('nel giorno di gara controlla ogni minuto', !r.saltato && r.modo === 'giorno di gara' && r.ogniMinuti === 1);
r = await giro(IMOLA + 1, 'un minuto dopo'); attesi('lavora ancora', !r.saltato);
r = await giro(IMOLA + 16 * 60, 'a mezzanotte'); attesi('di notte torna in riposo', r.modo === 'riposo');
anno2027 = true;
r = await giro(IMOLA + 3 * 24 * 60, 'venerdì 11: la federazione apre i comunicati 2027');
const com27 = await magazzino.leggi('dati/comunicati');
attesi('il nuovo anno dei comunicati si aggiunge da solo', r.comunicati === 4 && com27.anni[2027]?.[0]?.titolo === 'Calendario attività 2027' && com27.anni[2026].length === 3);
r = await giro(IMOLA + 4 * 24 * 60 + 60, 'sabato 12 dicembre alle 9: la gara aggiunta dopo');
attesi('la gara scoperta dal calendario fa partire il controllo al minuto', r.modo === 'giorno di gara' && r.ogniMinuti === 1);

// --- dati salvati nella forma vecchia: si rifanno da soli al primo giro, senza scaricare nulla ---
const stato = await magazzino.leggi('stato');
delete stato.formato; delete stato.gare;
await magazzino.scrivi('stato', stato);
await magazzino.scrivi('dati/eventi', [{ id: 'vecchio' }]);
for (const k of [...deposito.keys()]) if (k.startsWith('dati/gara-') || k.startsWith('dati/evento-')) deposito.delete(k);
r = await giro(IMOLA + 16 * 60 + 1, 'dopo un cambio di forma dei dati');
attesi('rifà i file dalle pagine salvate senza contattare la federazione', richieste.length === 0 && (await magazzino.leggi('dati/eventi')).length === 2 && [...deposito.keys()].filter((k) => k.startsWith('dati/gara-')).length === 85);

console.log(guasti ? `\nDa sistemare: ${guasti}` : '\nIl giro di aggiornamento si comporta come previsto.');
process.exit(guasti ? 1 : 0);
