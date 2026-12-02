// Dove la federazione pubblica le gare in corso, e come si scaricano le pagine.
import { dataIso } from './bacheca.js';

export const ELENCO = 'https://www.fisr.info/attivita/corsa_risultati.php';
const SITI = new Set(['www.fisr.info', 'www.fisr.it', 'attivita.rollergames.it']);

// Nella pagina dei risultati la stagione 2026/27 si chiede con anno=2027.
// Le bacheche in corso possono comparire anche sotto la stagione precedente: si controllano entrambe.
export function stagioniDaControllare(adesso = Date.now()) {
  const [a, m] = new Date(adesso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }).split('-').map(Number);
  const anno = m >= 10 ? a + 1 : a;
  return [anno, anno - 1];
}

// Accetta solo indirizzi di bacheche virtuali della corsa e li mette in forma pulita.
export function indirizzoBacheca(href) {
  let u;
  try { u = new URL(href, 'https://attivita.rollergames.it/'); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'attivita.rollergames.it' || u.username || u.password) return null;
  const m = u.pathname.match(/^\/corsa\/bacheca_virtuale\/((?:[\w-]+\/)*[\w-]+)(?:\/(?:index\.php)?)?$/);
  if (!m) return null;
  const cartella = `https://attivita.rollergames.it/corsa/bacheca_virtuale/${m[1]}/`;
  return { indice: cartella + 'index.php', cartella, nome: m[1].split('/').pop() };
}

const testo = (h) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// Sezione "Bacheche virtuali" in fondo alla pagina dei risultati.
export function leggiElencoBacheche(html) {
  const i = html.search(/Bacheche virtuali/i);
  if (i < 0) return [];
  const out = [];
  const re = /<b>((?:(?!<b>)[\s\S])*?)<a\s+href="([^"]*bacheca_virtuale[^"]*)"/gi;
  let m;
  const coda = html.slice(i);
  while ((m = re.exec(coda))) {
    const b = indirizzoBacheca(m[2]);
    if (!b) continue;
    const righe = m[1].split(/<br\s*\/?>/i).map(testo).filter(Boolean);
    const agg = righe.join(' ').match(/Aggiornamento del\s+(\d{1,2}\/\d{1,2}\/\d{2,4})\s+(\d{1,2})[:.](\d{2})/i);
    out.push({ indice: b.indice, nome: righe[0] || null, aggiornato: agg ? `${dataIso(agg[1])}T${agg[2].padStart(2, '0')}:${agg[3]}` : null });
  }
  return out;
}

// Scarica una pagina federale come testo. Solo siti federali, con un tempo massimo.
export async function scarica(url, { corpo = null, attesaMs = 8000 } = {}) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !SITI.has(u.hostname)) throw new Error('indirizzo non ammesso: ' + u.hostname);
  const r = await fetch(u, {
    method: corpo ? 'POST' : 'GET',
    body: corpo,
    headers: { 'User-Agent': 'NeosSkate/3 (lettore risultati pubblici; neos-skate.netlify.app)', ...(corpo ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    signal: AbortSignal.timeout(attesaMs),
    redirect: 'error',
  });
  if (!r.ok) throw new Error(`${u.pathname}: risposta ${r.status}`);
  const buf = await r.arrayBuffer();
  const tipo = r.headers.get('content-type') || '';
  return new TextDecoder(/iso-8859|windows-1252/i.test(tipo) ? 'windows-1252' : 'utf-8').decode(buf);
}

// ---------- calendario federale ----------
export const CALENDARIO_FISR = 'https://www.fisr.info/attivita/corsa_calendario.php';

// La pagina federale ha alcune lettere accentate codificate due volte ("CITTÃ " al posto di "CITTà"): le rimette a posto.
export function riparaTesto(s) {
  return String(s).replace(/[\u00c2\u00c3][\u0080-\u00bf]/g, (m) => {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(m, (c) => c.charCodeAt(0))); } catch { return m; }
  });
}

// Tabelle "t_mese_AAMM" del calendario: data, evento, località, organizzatore.
export function leggiCalendario(html) {
  const pulito = (h) => riparaTesto(h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&')).replace(/\s+/g, ' ').trim();
  const iso = (a, m, g) => `${a}-${String(m).padStart(2, '0')}-${String(g).padStart(2, '0')}`;
  const out = [];
  const blocchi = [...html.matchAll(/id="t_mese_(\d{2})(\d{2})"/g)];
  blocchi.forEach((b, i) => {
    const anno = 2000 + Number(b[1]), mese = Number(b[2]);
    const pezzo = html.slice(b.index, i + 1 < blocchi.length ? blocchi[i + 1].index : html.length);
    for (const tr of pezzo.matchAll(/<tr(?![^>]*table_header)[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const celle = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
      if (celle.length < 3) continue;
      const d = pulito(celle[0]).match(/^(\d{1,2})(?:\/(\d{1,2}))?(?:\s*-\s*(\d{1,2}))?\/(\d{1,2})$/);   // "04/10", "28-29/11", "30/04-02/05"
      if (!d) continue;
      const mFine = Number(d[4]), mInizio = d[2] ? Number(d[2]) : mFine;
      const annoDi = (m) => (m < mese - 6 ? anno + 1 : m > mese + 6 ? anno - 1 : anno);
      const nome = pulito(celle[1].split(/<br\s*\/?>|<i>/i)[0]);
      if (!nome) continue;
      out.push({
        dal: iso(annoDi(mInizio), mInizio, Number(d[1])), al: iso(annoDi(mFine), mFine, Number(d[3] || d[1])),
        luogo: pulito(celle[2]), nome, organizzatore: pulito(celle[3] || '') || null,
        ...(/non ancora autorizzata/i.test(celle[1]) ? { nota: 'non ancora autorizzata' } : {}),
      });
    }
  });
  return out.sort((a, b) => (a.dal < b.dal ? -1 : a.dal > b.dal ? 1 : 0));
}

// ---------- calendario degli eventi federali (campionati italiani, Trofeo Ranking, Giochi Tiezzi...) ----------
export const EVENTI_FISR = 'https://www.fisr.it/corsa/calendario-eventi.html';
const MESI = { gen: 1, feb: 2, mar: 3, apr: 4, mag: 5, giu: 6, lug: 7, ago: 8, set: 9, ott: 10, nov: 11, dic: 12 };

// Le schede "eve_card" danno giorno e mese senza anno: l'elenco parte dai prossimi eventi ed è in ordine di data.
// "oggi" è la data italiana (AAAA-MM-GG) da cui ricavare l'anno.
export function leggiEventiFisr(html, oggi) {
  const pulito = (h) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  const mg = (d) => `${String(d[1]).padStart(2, '0')}-${String(d[0]).padStart(2, '0')}`;
  const out = [];
  let anno = Number(oggi.slice(0, 4)), ultimo = oggi.slice(5);
  for (const pezzo of html.split(/<div class="eve_card">/).slice(1)) {
    const date = [...pezzo.matchAll(/<span class="giorno">\s*(\d{1,2})\s*<\/span>\s*<span class="mese">\s*([A-Za-z]{3})/g)].map((m) => [Number(m[1]), MESI[m[2].toLowerCase()]]);
    const titolo = pezzo.match(/<h3>\s*<a[^>]*>([\s\S]*?)<\/a>/);
    if (!date.length || !date[0][1] || !date[date.length - 1][1] || !titolo) continue;
    const inizio = mg(date[0]), fine = mg(date[date.length - 1]);
    if (out.length ? inizio < ultimo : fine < ultimo) anno += 1;      // la data torna indietro: è cambiato l'anno
    ultimo = inizio;
    const nome = pulito(titolo[1]);
    if (nome) out.push({ dal: `${anno}-${inizio}`, al: `${fine < inizio ? anno + 1 : anno}-${fine}`, luogo: null, nome, organizzatore: null });
  }
  return out;
}

// ---------- comunicati ufficiali ----------
// https://www.fisr.it/corsa/comunicati-ufficiali.html : una pagina con gli anni, e per ogni anno l'elenco dei documenti (PDF).
// L'app tiene solo titolo, data e indirizzo: il documento si apre sempre dal sito della federazione.
export const COMUNICATI_FISR = 'https://www.fisr.it/corsa/comunicati-ufficiali.html';
const MESI_INTERI = { gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6, luglio: 7, agosto: 8, settembre: 9, ottobre: 10, novembre: 11, dicembre: 12 };
const soloTesto = (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// Gli anni disponibili: [{ anno, indirizzo, quanti }]
export function leggiAnniComunicati(html) {
  const anni = [];
  for (const m of String(html).matchAll(/<a\s[^>]*href="(\/corsa\/comunicati-ufficiali\/category\/\d+-(\d{4})\.html)"[^>]*>\s*\d{4}\s*<\/a>\s*(?:<small>\s*\((\d+)\)\s*<\/small>)?/g)) {
    if (!anni.some((a) => a.anno === Number(m[2]))) anni.push({ anno: Number(m[2]), indirizzo: 'https://www.fisr.it' + m[1], quanti: m[3] ? Number(m[3]) : null });
  }
  return anni;
}

// I comunicati di un anno: [{ id, numero, titolo, data, indirizzo }], dal più recente
export function leggiComunicati(html) {
  const lista = [];
  for (const blocco of String(html).split(/class="pd-filebox"/).slice(1)) {
    const a = blocco.match(/<a\s[^>]*href="(\/corsa\/comunicati-ufficiali\/[^"]*[?&](?:amp;)?download=(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    const intero = soloTesto(a[3]);
    if (!intero) continue;
    const n = intero.match(/^C\.?\s?U\.?\s*(?:n[.°]?\s*)?(\d{1,3})\b[\s\-–:.]*/i);
    const d = blocco.match(/<span>\s*(\d{1,2})\s+([A-Za-zì]+)\s+(\d{4})\s*<\/span>/);
    const mese = d ? MESI_INTERI[d[2].toLowerCase()] : null;
    lista.push({
      id: Number(a[2]),
      numero: n ? Number(n[1]) : null,
      titolo: (n ? intero.slice(n[0].length) : intero).trim() || intero,
      data: mese ? `${d[3]}-${String(mese).padStart(2, '0')}-${d[1].padStart(2, '0')}` : null,
      indirizzo: 'https://www.fisr.it' + a[1].replace(/&amp;/g, '&'),
    });
  }
  return lista;
}
