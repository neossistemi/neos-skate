// Dove la federazione pubblica le gare in corso, e come si scaricano le pagine.
import { dataIso } from './bacheca.js';

export const ELENCO = 'https://www.fisr.info/attivita/corsa_risultati.php';
const SITI = new Set(['www.fisr.info', 'attivita.rollergames.it']);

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
