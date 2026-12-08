// Lettore delle pagine della "bacheca virtuale" FISR / Rollergames (pattinaggio corsa).
// Trasforma l'HTML pubblico in dati ordinati. Nessuna dipendenza esterna:
// funziona uguale nel browser, in Node e nelle Netlify Functions.

const ENTITA = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodifica(s) {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (tutto, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : tutto;
    }
    return ENTITA[e.toLowerCase()] ?? tutto;
  });
}

const testo = (html) => decodifica(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

function pulisci(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<ins[\s\S]*?<\/ins>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

function zone(html) {
  const h = pulisci(html);
  const a = h.indexOf('<!top>');
  const b = h.indexOf('<!bottom>');
  return {
    testa: a >= 0 ? h.slice(0, a) : h,
    corpo: h.slice(a >= 0 ? a + 6 : 0, b >= 0 ? b : h.length),
    piede: b >= 0 ? h.slice(b) : h,
  };
}

// "28/11/26" oppure "08/11/2026" -> "2026-11-28"
export function dataIso(s) {
  const m = String(s).match(/(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})/);
  if (!m) return null;
  const anno = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${anno}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

function intestazione(html) {
  const z = zone(html);
  const h3 = z.testa.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
  const righe = h3 ? h3[1].split(/<br\s*\/?>/i).map(testo).filter(Boolean) : [];
  const out = { nome: righe[0] || null, luogo: null, dal: null, al: null, organizzatore: null, titolo: null };
  for (const r of righe.slice(1)) {
    const org = r.match(/^Organizzato da\s+(.+)$/i);
    if (org) { out.organizzatore = org[1]; continue; }
    if (out.luogo === null && /\s-\s/.test(r) && !out.organizzatore) {
      const date = r.match(/\d{1,2}\/\d{1,2}\/\d{2,4}/g) || [];
      out.luogo = r.split(/\s-\s/)[0].trim();
      out.periodo = r.slice(r.indexOf(' - ') + 3).trim();
      if (date.length) { out.dal = dataIso(date[0]); out.al = dataIso(date[date.length - 1]); }
      continue;
    }
    out.titolo = r;
  }
  if (!out.titolo) { const t = html.match(/<title>([\s\S]*?)<\/title>/i); out.titolo = t ? testo(t[1]) : null; }
  const giudice = z.piede.match(/Giudice Arbitro\s*(?:<br\s*\/?>)?\s*<b>([\s\S]*?)<\/b>/i);
  const segr = z.piede.match(/La segreteria\s*(?:<br\s*\/?>)?\s*<b>([\s\S]*?)<\/b>/i);
  out.giudiceArbitro = giudice ? testo(giudice[1]) || null : null;
  out.segreteria = segr ? testo(segr[1]) || null : null;
  return out;
}

// ---------- titoli delle gare ----------

const CATEGORIE = ['RAGAZZI 12', 'SENIORES', 'JUNIORES', 'ALLIEVI', 'RAGAZZI', 'ESORDIENTI', 'GIOVANISSIMI', 'CUCCIOLI', 'PRIMI PASSI', 'MASTER'];
const TURNI = [
  [/^QUALIF(?:ICAZIONE|\.)?\s+/i, 'QUALIFICAZIONE'],
  [/^SEMIF(?:INALE|\.)?\s+/i, 'SEMIFINALE'],
  [/^QUARTI(?: DI FINALE)?\s+/i, 'QUARTI'],
  [/^BATTERI[AE]\s+/i, 'BATTERIE'],
  [/^FINALE\s+/i, 'FINALE'],
];

export function normalizzaTurno(s) {
  const t = String(s || '').trim();
  for (const [re, nome] of TURNI) if (re.test(t + ' ')) return nome;
  return t ? t.toUpperCase() : null;
}

// "QUALIFICAZIONE SENIORES F 500 m Sprint"  oppure  "500 m Sprint SENIORES F - CLASSIFICA FINALE"
export function leggiTitolo(titolo) {
  let t = String(titolo || '').replace(/\s+/g, ' ').trim();
  const out = { turno: null, categoria: null, sesso: null, specialita: null };
  const classifica = /\s*-\s*CLASSIFICA FINALE$/i.test(t);
  t = t.replace(/\s*-\s*CLASSIFICA FINALE$/i, '');
  for (const [re, nome] of TURNI) if (re.test(t)) { out.turno = nome; t = t.replace(re, ''); break; }
  if (classifica) {
    const m = t.match(/^(.*)\s([MF])$/);
    if (m) {
      out.sesso = m[2];
      const prima = m[1].trim();
      const cat = CATEGORIE.find((c) => prima.toUpperCase().endsWith(c)) || (prima.match(/(\S+(?:\+\S+)*)$/) || [])[1];
      out.categoria = cat || null;
      out.specialita = cat ? prima.slice(0, prima.length - cat.length).trim() : prima;
    } else out.specialita = t;
  } else {
    const m = t.match(/^(.*?)\s([MF])(?:\s+(.*))?$/);
    if (m) { out.categoria = m[1].trim(); out.sesso = m[2]; out.specialita = (m[3] || '').trim(); }
    else out.specialita = t;
  }
  if (!out.specialita) out.specialita = null;
  return out;
}

// ---------- tempi, punti, esiti ----------

export function tempoInMs(t) {
  const m = String(t).match(/^(?:(\d{1,2})\.)?(\d{1,2})\.(\d{3})$/);
  if (!m) return null;
  return (Number(m[1] || 0) * 60 + Number(m[2])) * 1000 + Number(m[3]);
}

export function formattaTempo(ms) {
  if (ms == null) return '';
  const min = Math.floor(ms / 60000);
  const sec = Math.floor((ms % 60000) / 1000);
  const mil = String(ms % 1000).padStart(3, '0');
  return min ? `${min}:${String(sec).padStart(2, '0')}.${mil}` : `${sec}.${mil}`;
}

const ESITI = [
  [/^N\.?P\.?$/i, 'NP'],                        // non partito
  [/^ELI?M\.?\s*T\.?\s*P\.?$/i, 'ELIM_TP'],     // eliminato per tempo
  [/^ELI?M\.?$/i, 'ELIM'],                      // eliminato
  [/^DOPP\.?$/i, 'DOPP'],                       // doppiato
  [/^SQUAL/i, 'SQ'],                            // squalificato
  [/^RIT/i, 'RIT'],                             // ritirato
];

function esito(s) {
  for (const [re, codice] of ESITI) if (re.test(s)) return codice;
  return null;
}

// Ultima colonna dei risultati: tempo, punti, tempo + punteggio, oppure un esito.
export function leggiPrestazione(grezzo) {
  const raw = String(grezzo || '').replace(/\s+/g, ' ').trim();
  const out = { grezzo: raw, tempo: null, ms: null, punti: null, punteggio: null, penalita: null, esito: null, ok: true };
  if (!raw) return out;
  const m = raw.match(/^((?:\d{1,2}\.)?\d{1,2}\.\d{3})(?:\s+(.+))?$/);
  if (m) {
    out.tempo = m[1]; out.ms = tempoInMs(m[1]);
    const resto = (m[2] || '').trim();
    if (!resto) return out;
    if (/^\d+(?:\.\d+)?$/.test(resto)) { out.punteggio = Number(resto); return out; }
    const pen = resto.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\((\w+)\)\s*=\s*(\d+(?:\.\d+)?)$/);
    if (pen) { out.punteggio = Number(pen[4]); out.penalita = { base: Number(pen[1]), tolti: Number(pen[2]), motivo: pen[3] }; return out; }
    const e = esito(resto);
    if (e) { out.esito = e; return out; }
    out.ok = false; return out;
  }
  if (/^\d+$/.test(raw)) { out.punti = Number(raw); return out; }
  const e = esito(raw);
  if (e) { out.esito = e; return out; }
  out.ok = false;
  return out;
}

// ---------- tabelle ----------

function societa(s) {
  const m = String(s).match(/^(.*?)\s*\(([A-Z]{2})\)$/);
  return m ? { societa: m[1].trim(), provincia: m[2] } : { societa: String(s).trim(), provincia: null };
}

function righe(tabellaHtml) {
  const out = [];
  const reTr = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let tr;
  while ((tr = reTr.exec(tabellaHtml))) {
    const celle = [];
    const reTd = /<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/gi;
    let td;
    while ((td = reTd.exec(tr[1]))) celle.push({ t: testo(td[2]), span: Number((td[1].match(/colspan\s*=\s*"?(\d+)/i) || [])[1] || 1) });
    out.push({ celle: celle.map((c) => c.t), span: celle.map((c) => c.span), grassetto: /<b>\s*[^<\s]/i.test(tr[1]) });
  }
  return out;
}

// Divide il corpo in blocchi: testo libero e tabelle, nell'ordine in cui compaiono.
function blocchi(corpo) {
  const out = [];
  const re = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let pos = 0, m;
  while ((m = re.exec(corpo))) {
    out.push({ tipo: 'testo', html: corpo.slice(pos, m.index) });
    out.push({ tipo: 'tabella', righe: righe(m[1]) });
    pos = m.index + m[0].length;
  }
  out.push({ tipo: 'testo', html: corpo.slice(pos) });
  return out;
}

function leggiNote(html) {
  const note = [];
  for (const pezzo of String(html).split(/<br\s*\/?>/i)) {
    const t = testo(pezzo);
    if (!t || /^Note$/i.test(t) || /^-+$/.test(t)) continue;
    let m;
    if ((m = t.match(/^Numero atleti alla partenza\s*:\s*(\d+)/i))) note.push({ tipo: 'partenti', n: Number(m[1]) });
    else if (/^Passano il turno/i.test(t)) note.push({ tipo: 'regola', testo: t, ...leggiRegola(t) });
    else if ((m = t.match(/^Tempo di gara\s*:\s*(\S+)/i))) note.push({ tipo: 'tempo_gara', tempo: m[1], ms: tempoInMs(m[1].replace(/^(\d)\./, '0$1.')) });
    else if ((m = t.match(/^(Falsa partenza|Ammonizione|Diffida|Squalifica)\s+(?:del|al)\s+n\.\s*(\d+)\s*(.*)$/i))) {
      note.push({ tipo: 'provvedimento', provvedimento: m[1].toLowerCase(), pettorale: Number(m[2]), atleta: m[3].trim() || null, testo: t });
    } else note.push({ tipo: 'altro', testo: t });
  }
  return note;
}

// "Passano il turno i migliori 5 tempi" / "Passano il turno i primi 7 di ogni batteria"
export function leggiRegola(t) {
  const out = { primiPerBatteria: null, miglioriTempi: null };
  let m;
  if ((m = t.match(/primi?\s+(\d+)\s+di ogni batteria/i))) out.primiPerBatteria = Number(m[1]);
  if ((m = t.match(/migliori\s+(\d+)\s+tempi/i))) out.miglioriTempi = Number(m[1]);
  return out;
}

const etichettaBatteria = (html) => {
  const b = [...String(html).matchAll(/<b>([\s\S]*?)<\/b>/gi)].pop();
  if (!b) return { prima: html, etichetta: null, n: null };
  const et = testo(b[1]);
  const n = et.match(/batteria n\.\s*(\d+)/i);
  return { prima: html.slice(0, b.index), etichetta: et, n: n ? Number(n[1]) : null };
};

const eFirma = (t) => t.righe.some((r) => r.celle.some((c) => /Giudice Arbitro|La segreteria/i.test(c)));
const num = (s) => (/^\d+$/.test(String(s).trim()) ? Number(s) : null);
// i punti delle società possono avere i decimali ("3910.5")
const numDec = (s) => { const t = String(s).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };

// ---------- pagine ----------

export function tipoPagina(file, titolo = '') {
  const f = String(file).split(/[\/?=]/).pop();
  if (/_P\.html?$/i.test(f)) return 'partenza';
  if (/_R\.html?$/i.test(f)) return 'risultati';
  if (/^cl_societa/i.test(f) || /Classifica per societa/i.test(titolo)) return 'societa';
  return 'classifica';
}

export function leggiPagina(html, file) {
  const testa = intestazione(html);
  const tipo = tipoPagina(file, testa.titolo || '');
  const avvisi = [];
  const base = { file: String(file).split(/[\/?=]/).pop(), tipo, titolo: testa.titolo, ...leggiTitolo(testa.titolo), avvisi };
  const bl = blocchi(zone(html).corpo).filter((b) => b.tipo !== 'tabella' || !eFirma(b));
  const idx = base.file.match(/^(\d+)_(\d+)_[PR]\./i);
  if (idx) { base.numeroGara = Number(idx[1]); base.numeroTurno = Number(idx[2]); }

  if (tipo === 'societa') {
    const tab = bl.find((b) => b.tipo === 'tabella');
    const out = { ...base, colonne: [], classifica: [] };
    if (!tab) { avvisi.push('tabella società non trovata'); return out; }
    const [capo, ...resto] = tab.righe;
    const salto = capo.span[0] > 1 ? 1 : 4;
    out.colonne = capo.celle.slice(salto).filter(Boolean);
    for (const r of resto) {
      if (r.celle.length < 4) continue;
      const perCategoria = {};
      out.colonne.forEach((c, i) => { const v = numDec(r.celle[4 + i] ?? ''); if (v != null) perCategoria[c] = v; });
      out.classifica.push({ pos: num(r.celle[0]), codiceSocieta: num(r.celle[1]), societa: r.celle[2], punti: numDec(r.celle[3]), perCategoria });
    }
    return out;
  }

  if (tipo === 'classifica') {
    const out = { ...base, turno: null, classifica: [], note: [] };
    for (const b of bl) {
      if (b.tipo === 'testo') { out.note.push(...leggiNote(b.html)); continue; }
      for (const r of b.righe) {
        const c = r.celle;
        if (c.length < 6) { if (c.join('')) avvisi.push('riga classifica inattesa: ' + c.join(' | ')); continue; }
        const p = leggiPrestazione(c[5]);
        if (!p.ok) avvisi.push('prestazione non riconosciuta: ' + c[5]);
        out.classifica.push({
          pos: num(c[0]), pettorale: num(c[1]), atleta: c[2] || null, codiceSocieta: num(c[3]), ...societa(c[4]),
          tempo: p.tempo, ms: p.ms, esito: p.esito,
          valore: c[6] === '' || c[6] == null ? null : (Number.isFinite(Number(c[6])) ? Number(c[6]) : c[6]),
          puntiSocieta: num(c[7] ?? ''),
        });
      }
    }
    return out;
  }

  // ordine di partenza e risultati: una o più batterie
  const out = { ...base, batterie: [], regola: null };
  let corrente = null;
  let etichetta = { etichetta: null, n: null };
  for (const b of bl) {
    if (b.tipo === 'testo') {
      const e = etichettaBatteria(b.html);
      const note = leggiNote(e.etichetta ? e.prima : b.html);
      for (const n of note) {
        if (n.tipo === 'regola') out.regola = { testo: n.testo, primiPerBatteria: n.primiPerBatteria, miglioriTempi: n.miglioriTempi };
        else if (corrente && n.tipo === 'partenti') corrente.partenti = n.n;
        else if (corrente && n.tipo === 'tempo_gara') { corrente.tempoGara = n.tempo; corrente.tempoGaraMs = n.ms; }
        else if (corrente) corrente.note.push(n);
        else if (n.tipo !== 'altro' || !/^(Ordine di partenza|Risultati)/i.test(n.testo)) avvisi.push('nota fuori batteria: ' + (n.testo || n.tipo));
      }
      if (e.etichetta) etichetta = e;
      continue;
    }
    corrente = { n: etichetta.n, righe: [], note: [] };
    out.batterie.push(corrente);
    for (const r of b.righe) {
      const c = r.celle;
      if (tipo === 'partenza') {
        if (c.length < 5) { if (c.join('')) avvisi.push('riga partenza inattesa: ' + c.join(' | ')); continue; }
        corrente.righe.push({ pettorale: num(c[0]), atleta: c[2] || null, codiceSocieta: num(c[3]), ...societa(c[4]) });
      } else {
        if (c.length < 6) { if (c.join('')) avvisi.push('riga risultati inattesa: ' + c.join(' | ')); continue; }
        const p = leggiPrestazione(c[5]);
        if (!p.ok) avvisi.push('prestazione non riconosciuta: ' + c[5]);
        corrente.righe.push({
          pos: num(c[0]), pettorale: num(c[1]), atleta: c[2] || null, codiceSocieta: num(c[3]), ...societa(c[4]),
          grezzo: p.grezzo, tempo: p.tempo, ms: p.ms, punti: p.punti, punteggio: p.punteggio, penalita: p.penalita, esito: p.esito,
          evidenziato: r.grassetto,
        });
      }
    }
  }
  if (!out.batterie.length) avvisi.push('nessuna tabella trovata');
  return out;
}

// Chi passa il turno. La bacheca evidenzia in grassetto i qualificati nelle semifinali;
// nelle qualificazioni a tempo non segna nulla e si applica la regola scritta nell'ordine di partenza.
export function segnaQualificati(risultati, partenza) {
  const tutte = risultati.batterie.flatMap((b) => b.righe);
  const regola = partenza?.regola || risultati.regola || null;
  let metodo = null;
  if (tutte.some((r) => r.evidenziato) && !tutte.every((r) => r.evidenziato)) {
    metodo = 'bacheca';
    for (const r of tutte) r.qualificato = r.evidenziato;
  } else if (regola && (regola.primiPerBatteria || regola.miglioriTempi)) {
    metodo = 'calcolato';
    for (const r of tutte) r.qualificato = false;
    if (regola.primiPerBatteria) for (const b of risultati.batterie) for (const r of b.righe) if (r.pos != null && r.pos <= regola.primiPerBatteria && !r.esito) r.qualificato = true;
    if (regola.miglioriTempi) {
      const altri = tutte.filter((r) => !r.qualificato && r.ms != null && !r.esito).sort((a, b) => a.ms - b.ms);
      for (const r of altri.slice(0, regola.miglioriTempi)) r.qualificato = true;
    }
  }
  risultati.qualificazione = metodo ? { metodo, regola: regola?.testo || null, qualificati: tutte.filter((r) => r.qualificato).length } : null;
  return risultati;
}

// ---------- pagina indice della bacheca ----------

export function leggiIndice(html, indirizzo = null) {
  const testa = intestazione(html);
  const z = zone(html);
  const agg = (testa.titolo || '').match(/Aggiornamento del\s+(\d{1,2}\/\d{1,2}\/\d{2,4})\s+(\d{1,2})[:.](\d{2})/i);
  const out = {
    indirizzo,
    evento: { nome: testa.nome, luogo: testa.luogo, periodo: testa.periodo || null, dal: testa.dal, al: testa.al, organizzatore: testa.organizzatore, giudiceArbitro: testa.giudiceArbitro, segreteria: testa.segreteria },
    aggiornato: agg ? `${dataIso(agg[1])}T${agg[2].padStart(2, '0')}:${agg[3]}` : null,
    programma: [], categorie: [], classificaSocieta: null, altre: [], recenti: [], avvisi: [],
  };

  const primaLista = z.corpo.search(/<b>[^<]*<\/b>\s*<ul>/i);
  const prog = primaLista >= 0 ? z.corpo.slice(0, primaLista) : z.corpo;
  for (const pezzo of prog.split(/<br\s*\/?>/i)) {
    const t = testo(pezzo);
    if (!t || /^-+$/.test(t)) continue;
    const m = t.match(/^(\d{1,3})\s*[-.)]?\s+(\S.*)$/);
    out.programma.push(m ? { n: Number(m[1]), testo: m[2] } : { testo: t });
  }

  const liste = primaLista >= 0 ? z.corpo.slice(primaLista) : '';
  const re = /<b>([^<]*)<\/b>\s*<ul>|<li>\s*([^<]+?)\s*<ul>|<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>(\s*<img[^>]*star[^>]*>)?/gi;
  let cat = null, gara = null, m;
  while ((m = re.exec(liste))) {
    if (m[1] !== undefined) {
      const nome = testo(m[1]);
      const cs = nome.match(/^(.*)\s([MF])$/);
      cat = { nome, categoria: cs ? cs[1] : nome, sesso: cs ? cs[2] : null, gare: [] };
      out.categorie.push(cat); gara = null; continue;
    }
    if (m[2] !== undefined) {
      gara = { specialita: testo(m[2]), numero: null, turni: [], classifica: null };
      if (cat) cat.gare.push(gara);
      continue;
    }
    const file = decodifica(m[3]).replace(/^.*show\.php\?fn=/i, '');
    const et = testo(m[4]);
    const nuovo = Boolean(m[5]);
    if (nuovo) out.recenti.push(file);
    if (/classifica per societ/i.test(et)) { out.classificaSocieta = file; continue; }
    const tipo = tipoPagina(file);
    const idx = file.match(/^(\d+)_(\d+)_[PR]\./i);
    if (tipo === 'classifica' && gara) { gara.classifica = file; const n = file.match(/_(\d+)\.html?$/i); if (n && gara.numero == null) gara.numero = Number(n[1]); continue; }
    if ((tipo === 'partenza' || tipo === 'risultati') && idx) {
      // collegamenti messi in fila senza il titolo della specialità (le "Gare abbinate"): ogni numero di gara è una gara a sé
      if (!gara || (cat && !cat.gare.includes(gara)) || (gara.inFila && gara.numero !== Number(idx[1]))) { gara = { specialita: et.replace(/^.*?(ordine di partenza|risultati)\s*/i, '') || et, numero: null, turni: [], classifica: null, inFila: true }; if (cat) cat.gare.push(gara); }
      if (gara.numero == null) gara.numero = Number(idx[1]);
      const nt = Number(idx[2]);
      let turno = gara.turni.find((t) => t.n === nt);
      if (!turno) { turno = { n: nt, nome: normalizzaTurno(et.split(/\s-\s/)[0].replace(/\s*-?\s*(ordine di partenza|risultati).*$/i, '')), partenza: null, risultati: null }; gara.turni.push(turno); }
      turno[tipo] = file;
      continue;
    }
    out.altre.push({ file, etichetta: et });
  }
  for (const c of out.categorie) for (const g of c.gare) g.turni.sort((a, b) => a.n - b.n);
  if (!out.evento.nome) out.avvisi.push('nome evento non trovato');
  if (!out.aggiornato) out.avvisi.push('data di aggiornamento non trovata');
  return out;
}

export function fileDellIndice(indice) {
  const f = [];
  for (const c of indice.categorie) for (const g of c.gare) {
    for (const t of g.turni) { if (t.partenza) f.push(t.partenza); if (t.risultati) f.push(t.risultati); }
    if (g.classifica) f.push(g.classifica);
  }
  if (indice.classificaSocieta) f.push(indice.classificaSocieta);
  for (const a of indice.altre) f.push(a.file);
  return [...new Set(f)];
}

// Mette insieme indice e pagine in un unico evento ordinato.
// "pagina" è una funzione che, dato il nome del file, restituisce l'HTML (o null se manca).
export function componiEvento(indiceHtml, pagina, indirizzo = null) {
  const indice = leggiIndice(indiceHtml, indirizzo);
  const avvisi = indice.avvisi.map((a) => 'indice: ' + a);
  const leggi = (file) => {
    if (!file) return null;
    const html = pagina(file);
    if (html == null) { avvisi.push(`${file}: pagina mancante`); return null; }
    const p = leggiPagina(html, file);
    for (const a of p.avvisi) avvisi.push(`${file}: ${a}`);
    delete p.avvisi;
    return p;
  };
  const gare = [];
  for (const c of indice.categorie) for (const g of c.gare) {
    const turni = g.turni.map((t, i) => {
      const partenza = leggi(t.partenza);
      const risultati = leggi(t.risultati);
      // i qualificati hanno senso solo se dopo c'è un altro turno
      if (risultati && i < g.turni.length - 1) segnaQualificati(risultati, partenza);
      return { n: t.n, nome: t.nome || risultati?.turno || partenza?.turno || null, filePartenza: t.partenza, fileRisultati: t.risultati, regola: partenza?.regola || null, qualificazione: risultati?.qualificazione || null, partenza: partenza ? partenza.batterie : null, risultati: risultati ? risultati.batterie : null };
    });
    const cl = leggi(g.classifica);
    gare.push({ numero: g.numero, categoria: c.categoria, sesso: c.sesso, specialita: g.specialita, turni, fileClassifica: g.classifica, classifica: cl ? cl.classifica : null, noteClassifica: cl ? cl.note : [] });
  }
  const soc = leggi(indice.classificaSocieta);
  return { indirizzo, evento: indice.evento, aggiornato: indice.aggiornato, programma: indice.programma, recenti: indice.recenti, gare, societa: soc ? { colonne: soc.colonne, classifica: soc.classifica } : null, avvisi };
}
