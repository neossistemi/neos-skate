// Prova il giro di aggiornamento senza toccare internet: una finta federazione serve le bacheche salvate.
//   node scripts/prova-aggiornamento.mjs archivio
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { aggiorna } from '../lib/aggiornamento.js';
import { ELENCO, CALENDARIO_FISR, EVENTI_FISR } from '../lib/federazione.js';

const radice = process.argv[2] || 'archivio';
const cartelle = Object.fromEntries(readdirSync(radice, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => [d.name.split('_').pop(), join(radice, d.name)]));
const base = (seg) => `https://attivita.rollergames.it/corsa/bacheca_virtuale/segretari/${seg}/`;

// --- finta federazione ---
const inElenco = { 2027: [], 2026: [] };            // bacheche elencate per stagione
const ritocchi = {};                                // pagine modificate durante la prova
let richieste = [];
let garaNuova = false;                              // una gara aggiunta più tardi al calendario federale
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
