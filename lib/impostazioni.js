// Ogni quanto l'app controlla le bacheche federali. Tutti i valori sono in minuti, le ore sono ora italiana.
// La funzione Netlify parte ogni minuto, ma quando non è il momento esce subito senza fare nulla.
export const IMPOSTAZIONI = {
  direttaMinuti: 1,              // gara in corso (la bacheca è cambiata da meno di 45 minuti)
  giornoDiGaraMinuti: 1,         // giorno di gara in calendario, tra oraInizio e oraFine
  riposoFineSettimanaMinuti: 10, // sabato e domenica senza gare note, tra oraInizio e oraFine
  riposoMinuti: 240,             // tutti gli altri momenti: ogni 4 ore
  oraInizio: 7,                  // dalle 07:00
  oraFine: 23,                   // alle 23:00
};
