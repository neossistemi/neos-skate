// Ogni quanto l'app controlla le bacheche federali. Tutti i valori sono in minuti, le ore sono ora italiana.
// La funzione Netlify parte ogni minuto, ma quando non è il momento esce subito senza fare nulla.
export const IMPOSTAZIONI = {
  direttaMinuti: 1,              // gara in corso (la bacheca è cambiata da meno di 45 minuti)
  giornoDiGaraMinuti: 1,         // giorno di gara in calendario, tra oraInizio e oraFine
  riposoMinuti: 240,             // giorni senza gare: ogni 4 ore
  calendarioOre: 24,             // ogni quanto rilegge il calendario federale per sapere i giorni di gara
  comunicatiOre: 4,              // ogni quanto rilegge i comunicati ufficiali della federazione
  comunicatiDalAnno: 2026,       // da che anno mostrarli (gli anni seguenti si aggiungono da soli)
  oraInizio: 7,                  // dalle 07:00
  oraFine: 23,                   // alle 23:00
};
