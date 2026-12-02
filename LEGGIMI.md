# NEOS-SKATE 3 – risultati del pattinaggio corsa

Stato: **fase 3 – aggiornamento automatico pronto, non ancora pubblicato**.
L'app e il giro di aggiornamento sono provati in locale su dati veri; le funzioni Netlify non hanno ancora girato sul servizio vero.
Il sito e il repository attuali non sono stati toccati.

## Cosa c'è

| Cartella | Contenuto |
|---|---|
| `lib/bacheca.js` | Il lettore: trasforma le pagine della bacheca virtuale FISR/Rollergames in dati ordinati. Nessuna dipendenza. |
| `scripts/prova-lettore.mjs` | Prova il lettore su tutte le bacheche salvate e fa i controlli incrociati. |
| `logo/` | Il logo: `logo.py` lo disegna, più le versioni SVG nei tre colori. Le icone dell'app sono in `sito/`. |
| `archivio/` | Le bacheche salvate così come le serve il sito (Pescara 28-29/11/26, Imola 08/11/26). |
| `sito/` | L'app: `index.html`, `app.js`, `stile.css` e la cartella `dati/` che l'app legge. È la cartella da pubblicare. |
| `scripts/costruisci-dati.mjs` | Rigenera `sito/dati/` partendo dall'archivio. |
| `scripts/prova-schermate.mjs` | Disegna le schermate senza browser e segnala valori vuoti o errori. |
| `lib/aggiornamento.js` | Il giro di aggiornamento: elenco federale, pagine nuove, dati dell'app. |
| `lib/federazione.js` | Dove si trovano le bacheche in corso e come si scaricano le pagine. |
| `lib/dati.js` | Dai dati letti ai file che l'app mostra. |
| `netlify/functions/aggiorna.mjs` | Funzione programmata: fa un giro di aggiornamento ogni minuto e salva su Netlify Blobs. |
| `netlify/functions/api.mjs` | Dà all'app i dati salvati: `/api/eventi`, `/api/evento/<id>`, `/api/atleti`, `/api/stato`, `/api/grezzo/<id>`. |
| `scripts/prova-aggiornamento.mjs` | Simula una gara in corso con una finta federazione e controlla il giro di aggiornamento. |
| `scripts/salva-archivio.mjs` | Copia in `archivio/` le pagine originali delle gare lette in diretta. |
| `scripts/versione.mjs` | Lo esegue Netlify a ogni pubblicazione: dà una sigla alla versione, così l'app aperta sui telefoni propone "Aggiorna". Non va eseguito a mano nel progetto. |
| `.github/workflows/archivio.yml` | Lancia il salvataggio ogni notte su GitHub, senza far ripubblicare il sito. |

## Come provarlo

    node scripts/prova-lettore.mjs archivio
    node scripts/prova-aggiornamento.mjs archivio
    node scripts/costruisci-dati.mjs archivio sito/dati

Per vedere l'app sul proprio computer: aprire un terminale nella cartella `sito` e lanciare
`python -m http.server 8000`, poi aprire `http://localhost:8000`.

Serve solo Node 20 o superiore, senza installare nulla.

## Cosa legge il lettore

- **Indice della bacheca**: evento, luogo, date, organizzatore, ora dell'ultimo aggiornamento, programma,
  elenco di categorie, gare, turni e classifiche, stampe uscite negli ultimi 5 minuti.
- **Ordini di partenza**: batterie, pettorale, atleta, società, provincia, regola di passaggio del turno.
- **Risultati di turno**: posizione, tempo o punti, punteggio delle categorie giovanili con eventuale penalità,
  esiti (non partito, eliminato, doppiato, squalificato, ritirato), false partenze, ammonizioni, diffide, squalifiche.
- **Classifiche finali** di categoria e **classifica per società**.
- **Chi passa il turno**: dove la bacheca lo evidenzia si usa quello; dove non lo segna si applica la regola
  scritta nell'ordine di partenza.

## Come si trovano le gare (per le fasi successive)

- Le gare in corso sono elencate nella sezione "Bacheche virtuali" in fondo alla pagina
  `https://www.fisr.info/attivita/corsa_risultati.php` (da controllare sia nella stagione corrente sia nella precedente).
- Ogni bacheca resta al suo indirizzo `…/bacheca_virtuale/segretari/<numero>/index.php` finché quel segretario non la riusa.
- Dopo l'omologazione nell'archivio federale restano solo le classifiche finali: batterie e turni vanno salvati prima.

## Ogni quanto controlla

I tempi si cambiano in `lib/impostazioni.js`. La funzione Netlify parte ogni minuto, ma quando non è il momento esce subito.

| Momento | Controllo |
|---|---|
| Gara in corso (bacheca cambiata da meno di 45 minuti) | ogni minuto |
| Giorno di gara in calendario, dalle 7 alle 23 | ogni minuto |
| Giorni senza gare | ogni 4 ore |

I giorni di gara vengono dal calendario federale, che l'app rilegge una volta al giorno, e dalle date delle bacheche già viste.
`lib/calendario.js` è solo la copia di riserva, usata finché il calendario non è stato letto.

I comunicati ufficiali della federazione (pagina "comunicati ufficiali" di fisr.it, dal 2026 in poi) vengono riletti ogni 4 ore, mai mentre l'app sta leggendo una gara. L'app tiene solo numero, titolo, data e collegamento: i PDF si aprono dal sito federale. `sito/dati/comunicati.json` è l'elenco di partenza, usato finché non arriva la prima lettura. Anno di partenza e frequenza sono in `lib/impostazioni.js`.

## Come si aggiorna da sola

1. A ogni controllo (al massimo ogni 2 minuti durante le gare) legge la sezione "Bacheche virtuali" della pagina federale dei risultati.
2. Per ogni bacheca nuova o cambiata legge l'indice, poi le pagine mancanti e quelle con la stella, a lotti di 90 per giro.
3. Ogni mezz'ora, se la gara è cambiata, rilegge tutto: le correzioni non sempre hanno la stella.
4. A gare finite fa solo il controllo dell'elenco. Ogni notte GitHub copia le pagine originali delle gare nuove in `archivio/`, così restano anche fuori da Netlify.

L'app unisce l'archivio del progetto (`sito/dati`) con i dati salvati in diretta: se una gara è in tutti e due, vince quella in diretta.

## Velocità con molti spettatori

- **Dati a pezzi:** per ogni gara c'è un indice leggero (`evento-<id>`) e un file per specialità (`gara-<id>-<chiave>`). Il telefono scarica solo quello che guarda.
- **Niente di nuovo:** l'indice porta un'impronta per ogni specialità; l'app la riscarica solo se è cambiata, e il server risponde "non modificato" quando il file è lo stesso.
- **Copia condivisa:** le risposte di `/api` restano 10 secondi sulla rete di Netlify e vengono servite a tutti; poi si rinnovano in background.
- **Copia sul telefono:** `sito/sw.js` salva app e ultimi dati visti. Se la rete non risponde entro 2-3 secondi mostra quelli, con un avviso.
- **Caratteri in casa:** `sito/caratteri/`, senza richieste a siti esterni.
