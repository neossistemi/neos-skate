// Il giro di aggiornamento: guarda quali bacheche sono in corso, legge le pagine nuove e rifà i dati dell'app.
// Non sa nulla di Netlify: riceve un "magazzino" (leggi/scrivi) e una funzione "scarica", così si prova anche in locale.
import { leggiIndice, fileDellIndice, componiEvento } from './bacheca.js';
import { ELENCO, CALENDARIO_FISR, EVENTI_FISR, COMUNICATI_FISR, stagioniDaControllare, leggiElencoBacheche, leggiCalendario, leggiEventiFisr, leggiAnniComunicati, leggiComunicati, indirizzoBacheca } from './federazione.js';
import { FORMATO, idEvento, prepara, unisciAtleti, unisciEventi } from './dati.js';
import { IMPOSTAZIONI } from './impostazioni.js';
import { CALENDARIO } from './calendario.js';

const MIN = 60000;
const PAGINE_PER_GIRO = 90;      // una funzione programmata ha 30 secondi: si legge a lotti
const IN_PARALLELO = 6;

// "2026-11-29T19:59" (ora italiana) -> istante
function istanteItaliano(iso) {
  if (!iso) return null;
  const comeUtc = Date.parse(iso + ':00Z');
  const aRoma = Date.parse(new Date(comeUtc).toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }).replace(' ', 'T') + 'Z');
  return comeUtc - (aRoma - comeUtc);
}

// Decide il ritmo: ogni minuto se c'è una gara, molto più lento tra una gara e l'altra.
export function ritmo(stato, adesso, imp = IMPOSTAZIONI, calendario = stato.giorniGara?.length ? stato.giorniGara.map(([dal, al]) => ({ dal, al })) : CALENDARIO) {
  const roma = new Date(adesso).toLocaleString('sv-SE', { timeZone: 'Europe/Rome' });        // "2026-11-30 16:40:00"
  const oggi = roma.slice(0, 10), ora = Number(roma.slice(11, 13));
  const bacheche = Object.values(stato.bacheche || {});
  if (bacheche.some((b) => b.cambiata && adesso - b.cambiata < 45 * MIN)) return { modo: 'gara in corso', ogni: imp.direttaMinuti };
  if (bacheche.some((b) => (b.coda || []).length)) return { modo: 'lettura di una bacheca', ogni: 1 };
  const diGiorno = ora >= imp.oraInizio && ora < imp.oraFine;
  const garaOggi = calendario.some((c) => c.dal <= oggi && oggi <= c.al) || bacheche.some((b) => b.dal && b.dal <= oggi && oggi <= (b.al || b.dal));
  if (garaOggi && diGiorno) return { modo: 'giorno di gara', ogni: imp.giornoDiGaraMinuti };
  return { modo: 'riposo', ogni: imp.riposoMinuti };
}

async function aLotti(elenco, quanti, lavoro) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(quanti, elenco.length) }, async () => { while (i < elenco.length) await lavoro(elenco[i++]); }));
}

// Rifà i file dell'app per una gara partendo dalle pagine salvate. Riscrive solo le specialità cambiate.
async function pubblica(magazzino, id, grezzo, indirizzo, daLeggere) {
  const p = prepara(componiEvento(grezzo.indice, (f) => grezzo.pagine[f] ?? null, indirizzo), id);
  p.riepilogo.pagineDaLeggere = daLeggere;
  const prima = await magazzino.leggi(`dati/evento-${id}`);
  const vecchie = new Map((prima?.formato === FORMATO ? prima.gare : []).map((g) => [String(g.chiave), g.v]));
  const cambiate = p.indice.gare.filter((g) => vecchie.get(String(g.chiave)) !== g.v);
  await aLotti(cambiate, 8, (g) => magazzino.scrivi(`dati/gara-${id}-${g.chiave}`, p.gare[g.chiave]));
  await magazzino.scrivi(`dati/evento-${id}`, p.indice);        // l'indice per ultimo: non cita mai una specialità non ancora scritta
  await magazzino.scrivi('dati/eventi', unisciEventi(await magazzino.leggi('dati/eventi'), p.riepilogo));
  await magazzino.scrivi('dati/atleti', unisciAtleti(await magazzino.leggi('dati/atleti'), id, p.atleti));
  return { specialitaScritte: cambiate.length, avvisi: p.avvisi.filter((a) => !/pagina mancante/.test(a)).length };
}

export async function aggiorna({ magazzino, scarica, adesso = Date.now(), tempoMs = 20000 }) {
  const scadenza = Date.now() + tempoMs;
  const stato = (await magazzino.leggi('stato')) || { elenco: 0, bacheche: {}, formato: FORMATO };
  // se è cambiata la forma dei file, rifà subito quelli delle gare già salvate (senza scaricare nulla)
  if (stato.formato !== FORMATO) {
    await magazzino.scrivi('dati/eventi', []);
    await magazzino.scrivi('dati/atleti', []);
    const ids = new Set([...(stato.gare || []), ...Object.values(stato.bacheche || {}).map((b) => b.id).filter(Boolean)]);
    for (const id of ids) {
      const grezzo = await magazzino.leggi(`grezzo/${id}`);
      const b = Object.values(stato.bacheche || {}).find((x) => x.id === id);
      if (grezzo?.indice) await pubblica(magazzino, id, grezzo, grezzo.indirizzo || null, (b?.coda || []).length);
    }
    stato.gare = [...ids];
    stato.formato = FORMATO;
    await magazzino.scrivi('stato', stato);
  }
  // tra una gara e l'altra si lavora di rado: se non è ancora il momento si esce senza toccare nulla
  const passo = ritmo(stato, adesso);
  if (stato.ultimoLavoro && adesso - stato.ultimoLavoro < passo.ogni * MIN - 20000) return { saltato: true, modo: passo.modo, ogniMinuti: passo.ogni };
  stato.ultimoLavoro = adesso;
  const rapporto = { modo: passo.modo, ogniMinuti: passo.ogni, quando: new Date(adesso).toISOString(), elencoLetto: false, bachecheControllate: 0, pagineLette: 0, gareAggiornate: [], errori: [] };
  const errore = (dove, e) => rapporto.errori.push(`${dove}: ${e?.message || e}`);
  const calda = (b) => b.cambiata && adesso - b.cambiata < 45 * MIN;

  // 0. calendario federale: una volta al giorno, per sapere in anticipo i giorni di gara
  if (adesso - (stato.calendarioLetto || 0) >= IMPOSTAZIONI.calendarioOre * 60 * MIN - 20000) {
    try {
      // due fonti: il "calendario gare" con i trofei e il "calendario eventi" con campionati italiani e gare federali
      const gare = leggiCalendario(await scarica(CALENDARIO_FISR));
      if (!gare.length) throw new Error('nessuna gara trovata nel calendario gare');
      try {
        const oggi = new Date(adesso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
        let html = '';
        for (let da = 0; da <= 50; da += 10) {
          const pagina = await scarica(da ? `${EVENTI_FISR}?start=${da}` : EVENTI_FISR);
          html += pagina;
          if (!pagina.includes(`calendario-eventi.html?start=${da + 10}`)) break;
        }
        const noti = new Set(gare.map((g) => `${g.dal}|${g.nome.toLowerCase()}`));
        for (const e of leggiEventiFisr(html, oggi)) if (!noti.has(`${e.dal}|${e.nome.toLowerCase()}`)) gare.push(e);
        gare.sort((a, b) => (a.dal < b.dal ? -1 : a.dal > b.dal ? 1 : 0));
      } catch (e) { errore('calendario eventi federali', e); }
      await magazzino.scrivi('dati/calendario', gare);
      stato.giorniGara = gare.map((g) => [g.dal, g.al]);
      stato.calendarioLetto = adesso; rapporto.calendario = gare.length;
    } catch (e) { errore('calendario federale', e); }
  }

  // 0b. comunicati ufficiali della federazione: ogni poche ore, mai mentre si sta leggendo una gara
  if (passo.modo !== 'gara in corso' && passo.modo !== 'lettura di una bacheca' && adesso - (stato.comunicatiLetti || 0) >= IMPOSTAZIONI.comunicatiOre * 60 * MIN - 20000) {
    try {
      const annoOggi = Number(new Date(adesso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }).slice(0, 4));
      const anni = leggiAnniComunicati(await scarica(COMUNICATI_FISR)).filter((a) => a.anno >= IMPOSTAZIONI.comunicatiDalAnno);
      if (!anni.length) throw new Error('nessun anno trovato nella pagina dei comunicati');
      const prima = (await magazzino.leggi('dati/comunicati')) || {};
      const nuovi = { letto: new Date(adesso).toISOString(), anni: { ...(prima.anni || {}) } };
      for (const a of anni) {
        if (a.anno < annoOggi - 1 && nuovi.anni[a.anno]?.length) continue;      // gli anni chiusi non cambiano più
        const lista = leggiComunicati(await scarica(a.indirizzo));
        if (!lista.length && a.quanti) throw new Error(`comunicati ${a.anno}: elenco vuoto, ne erano attesi ${a.quanti}`);
        nuovi.anni[a.anno] = lista;
      }
      await magazzino.scrivi('dati/comunicati', nuovi);
      stato.comunicatiLetti = adesso;
      rapporto.comunicati = Object.values(nuovi.anni).reduce((n, l) => n + l.length, 0);
    } catch (e) {
      errore('comunicati federali', e);
      stato.comunicatiLetti = adesso - IMPOSTAZIONI.comunicatiOre * 60 * MIN + 30 * MIN;   // si riprova tra mezz'ora, non a ogni giro
    }
  }

  // 1. elenco federale delle bacheche in corso: ogni 5 minuti, ogni 2 se c'è una gara in corso
  const inCorso = Object.values(stato.bacheche).some(calda);
  if (adesso - (stato.elenco || 0) >= (inCorso || passo.modo === 'giorno di gara' ? 2 : 5) * MIN - 20000) {
    try {
      for (const anno of stagioniDaControllare(adesso)) {
        const html = await scarica(ELENCO, { corpo: `anno=${anno}` });
        for (const v of leggiElencoBacheche(html)) {
          const b = (stato.bacheche[v.indice] ||= {});
          b.inElenco = adesso; b.aggElenco = v.aggiornato; b.nome = v.nome;
        }
      }
      stato.elenco = adesso; rapporto.elencoLetto = true;
    } catch (e) { errore('elenco federale', e); }
  }

  // 2. bacheche da guardare in questo giro
  for (const [indice, b] of Object.entries(stato.bacheche)) {
    if (Date.now() > scadenza) break;
    const daGuardare = !b.id || (b.aggElenco && b.aggElenco !== b.aggiornato) || calda(b) || (b.coda || []).length || adesso - (b.controllata || 0) > 6 * 60 * MIN;
    if (!daGuardare) continue;
    const dove = indirizzoBacheca(indice);
    if (!dove) { delete stato.bacheche[indice]; continue; }
    try {
      const html = await scarica(dove.indice);
      const ind = leggiIndice(html, dove.indice);
      b.controllata = adesso; rapporto.bachecheControllate++;
      if (!ind.evento.nome || !ind.evento.dal || !ind.evento.luogo) throw new Error('indice senza nome, luogo o data');
      const id = idEvento(ind.evento, dove.nome);
      if (b.id !== id) Object.assign(b, { id, aggiornato: null, coda: [], piena: 0, pienaAgg: null, falliti: {} });   // gara nuova sulla stessa bacheca
      b.dal = ind.evento.dal; b.al = ind.evento.al;

      const grezzo = (await magazzino.leggi(`grezzo/${id}`)) || { indirizzo: dove.indice, indice: null, pagine: {} };
      const tutti = fileDellIndice(ind).filter((f) => /^[\w.-]+\.html?$/i.test(f));
      const coda = new Set(b.coda || []);
      const indiceCambiato = ind.aggiornato !== b.aggiornato || grezzo.indice == null;
      for (const f of tutti) if (!(f in grezzo.pagine)) coda.add(f);
      if (indiceCambiato) {
        for (const f of ind.recenti) if (tutti.includes(f)) coda.add(f);
        const stampa = istanteItaliano(ind.aggiornato);
        if (stampa && Math.abs(adesso - stampa) < 60 * MIN) b.cambiata = adesso;     // la gara è in corso adesso
        grezzo.indice = html;
      }
      // rilettura completa di sicurezza: le correzioni non sempre hanno la stella
      if (b.pienaAgg !== ind.aggiornato && adesso - (b.piena || 0) > 30 * MIN) { tutti.forEach((f) => coda.add(f)); b.piena = adesso; b.pienaAgg = ind.aggiornato; }

      const lotto = [...coda].slice(0, PAGINE_PER_GIRO);
      let lette = 0;
      await aLotti(lotto, IN_PARALLELO, async (f) => {
        if (Date.now() > scadenza) return;
        try {
          grezzo.pagine[f] = await scarica(`${dove.cartella}show.php?fn=${encodeURIComponent(f)}`);
          coda.delete(f); lette++;
        } catch (e) {
          b.falliti = b.falliti || {};
          b.falliti[f] = (b.falliti[f] || 0) + 1;
          if (b.falliti[f] >= 5) { coda.delete(f); errore(`${id}/${f}`, e); }
        }
      });
      b.coda = [...coda];
      b.aggiornato = ind.aggiornato;
      rapporto.pagineLette += lette;

      if (lette || indiceCambiato) {
        await magazzino.scrivi(`grezzo/${id}`, grezzo);
        const esito = await pubblica(magazzino, id, grezzo, dove.indice, b.coda.length);
        stato.gare = [...new Set([...(stato.gare || []), id])];
        rapporto.gareAggiornate.push({ id, pagineLette: lette, daLeggere: b.coda.length, ...esito });
      }
    } catch (e) { b.controllata = adesso; errore(indice, e); }
  }

  stato.ultimoGiro = rapporto;
  await magazzino.scrivi('stato', stato);
  return rapporto;
}
