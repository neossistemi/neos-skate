// Dà all'app i dati salvati dalla funzione di aggiornamento.
// Le risposte restano in copia sulla rete di Netlify: con dieci o diecimila spettatori il lavoro è lo stesso.
import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { ritmo } from '../../lib/aggiornamento.js';
import { IMPOSTAZIONI } from '../../lib/impostazioni.js';

// secondi = per quanto la copia condivisa vale come fresca; poi viene servita lo stesso mentre si rinnova in background
function risposta(req, dato, { stato = 200, secondi = 10 } = {}) {
  const corpo = JSON.stringify(dato);
  const etag = `"${createHash('sha1').update(corpo).digest('hex').slice(0, 16)}"`;
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=0, must-revalidate',                       // il telefono chiede sempre "è cambiato?"
    'Netlify-CDN-Cache-Control': stato === 200 ? `public, durable, max-age=${secondi}, stale-while-revalidate=120` : 'no-store',
    ETag: etag,
  };
  if (stato === 200 && (req.headers.get('if-none-match') || '').replace(/^W\//, '') === etag) return new Response(null, { status: 304, headers });   // niente di nuovo
  return new Response(corpo, { status: stato, headers });
}

export default async (req) => {
  const indirizzo = new URL(req.url);
  const percorso = indirizzo.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const deposito = getStore({ name: 'neos-skate', consistency: 'strong' });
  const leggi = (chiave) => deposito.get(chiave, { type: 'json' });
  const manca = () => risposta(req, { errore: 'non trovato' }, { stato: 404 });
  try {
    if (percorso === 'eventi') return risposta(req, (await leggi('dati/eventi')) || []);
    if (percorso === 'atleti') return risposta(req, (await leggi('dati/atleti')) || [], { secondi: 120 });
    if (percorso === 'calendario') return risposta(req, (await leggi('dati/calendario')) || [], { secondi: 1800 });
    if (percorso === 'comunicati') return risposta(req, (await leggi('dati/comunicati')) || { anni: {} }, { secondi: 1800 });
    let m;
    if ((m = percorso.match(/^evento\/([a-z0-9-]+)$/))) {
      const ev = await leggi(`dati/evento-${m[1]}`);
      return ev ? risposta(req, ev) : manca();
    }
    if ((m = percorso.match(/^gara\/([a-z0-9-]+)\/([a-z0-9-]+)$/))) {
      const g = await leggi(`dati/gara-${m[1]}-${m[2]}`);
      return g ? risposta(req, g) : manca();
    }
    if ((m = percorso.match(/^grezzo\/([a-z0-9-]+)$/))) {       // pagine originali, per metterle in archivio
      const g = await leggi(`grezzo/${m[1]}`);
      if (!g) return manca();
      // a pezzi, perché una gara grande supera la dimensione massima di una risposta
      const file = Object.keys(g.pagine || {}).sort();
      const da = Math.max(0, Number(indirizzo.searchParams.get('da')) || 0);
      const n = Math.min(120, Math.max(1, Number(indirizzo.searchParams.get('n')) || 80));
      const pagine = Object.fromEntries(file.slice(da, da + n).map((f) => [f, g.pagine[f]]));
      return risposta(req, { indirizzo: g.indirizzo, indice: da === 0 ? g.indice : undefined, file, pagine }, { secondi: 300 });
    }
    if (percorso === 'stato') {
      const s = (await leggi('stato')) || {};
      const passo = ritmo(s, Date.now());
      return risposta(req, {
        ritmo: { modo: passo.modo, ogniMinuti: passo.ogni, prossimoControllo: s.ultimoLavoro ? new Date(s.ultimoLavoro + passo.ogni * 60000).toISOString() : null, impostazioni: IMPOSTAZIONI },
        ultimoGiro: s.ultimoGiro || null,
        elencoLetto: s.elenco ? new Date(s.elenco).toISOString() : null,
        calendarioLetto: s.calendarioLetto ? new Date(s.calendarioLetto).toISOString() : null,
        comunicatiLetti: s.comunicatiLetti ? new Date(s.comunicatiLetti).toISOString() : null,
        giorniDiGara: (s.giorniGara || []).length,
        bacheche: Object.entries(s.bacheche || {}).map(([ind, b]) => ({ indirizzo: ind, gara: b.id || null, nome: b.nome || null, aggiornato: b.aggiornato || null, pagineDaLeggere: (b.coda || []).length, controllata: b.controllata ? new Date(b.controllata).toISOString() : null })),
      }, { secondi: 20 });
    }
    return manca();
  } catch (e) {
    return risposta(req, { errore: String(e?.message || e) }, { stato: 500 });
  }
};

export const config = { path: '/api/*' };
