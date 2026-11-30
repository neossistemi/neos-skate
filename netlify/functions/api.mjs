// Dà all'app i dati salvati dalla funzione di aggiornamento.
import { getStore } from '@netlify/blobs';
import { ritmo } from '../../lib/aggiornamento.js';
import { IMPOSTAZIONI } from '../../lib/impostazioni.js';

const risposta = (dato, stato = 200, secondi = 15) => new Response(JSON.stringify(dato), {
  status: stato,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${secondi}` },
});

export default async (req) => {
  const percorso = new URL(req.url).pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const deposito = getStore({ name: 'neos-skate', consistency: 'strong' });
  const leggi = (chiave) => deposito.get(chiave, { type: 'json' });
  try {
    if (percorso === 'eventi') return risposta((await leggi('dati/eventi')) || []);
    if (percorso === 'atleti') return risposta((await leggi('dati/atleti')) || [], 200, 60);
    if (percorso === 'calendario') return risposta((await leggi('dati/calendario')) || [], 200, 600);
    let m;
    if ((m = percorso.match(/^evento\/([a-z0-9-]+)$/))) {
      const ev = await leggi(`dati/evento-${m[1]}`);
      return ev ? risposta(ev) : risposta({ errore: 'gara non trovata' }, 404);
    }
    if ((m = percorso.match(/^grezzo\/([a-z0-9-]+)$/))) {       // pagine originali, per metterle in archivio
      const g = await leggi(`grezzo/${m[1]}`);
      return g ? risposta(g, 200, 300) : risposta({ errore: 'gara non trovata' }, 404);
    }
    if (percorso === 'stato') {
      const s = (await leggi('stato')) || {};
      const passo = ritmo(s, Date.now());
      return risposta({
        ritmo: { modo: passo.modo, ogniMinuti: passo.ogni, prossimoControllo: s.ultimoLavoro ? new Date(s.ultimoLavoro + passo.ogni * 60000).toISOString() : null, impostazioni: IMPOSTAZIONI },
        ultimoGiro: s.ultimoGiro || null,
        elencoLetto: s.elenco ? new Date(s.elenco).toISOString() : null,
        calendarioLetto: s.calendarioLetto ? new Date(s.calendarioLetto).toISOString() : null,
        giorniDiGara: (s.giorniGara || []).length,
        bacheche: Object.entries(s.bacheche || {}).map(([indirizzo, b]) => ({ indirizzo, gara: b.id || null, nome: b.nome || null, aggiornato: b.aggiornato || null, pagineDaLeggere: (b.coda || []).length, controllata: b.controllata ? new Date(b.controllata).toISOString() : null })),
      }, 200, 5);
    }
    return risposta({ errore: 'indirizzo non valido' }, 404);
  } catch (e) {
    return risposta({ errore: String(e?.message || e) }, 500, 0);
  }
};

export const config = { path: '/api/*' };
