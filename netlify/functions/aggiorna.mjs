// Parte da sola ogni minuto: controlla le bacheche federali e salva le novità.
import { getStore } from '@netlify/blobs';
import { aggiorna } from '../../lib/aggiornamento.js';
import { scarica } from '../../lib/federazione.js';

export default async () => {
  const deposito = getStore({ name: 'neos-skate', consistency: 'strong' });
  const magazzino = {
    leggi: (chiave) => deposito.get(chiave, { type: 'json' }),
    scrivi: (chiave, valore) => deposito.setJSON(chiave, valore),
  };
  const rapporto = await aggiorna({ magazzino, scarica, tempoMs: 22000 });
  if (!rapporto.saltato) console.log(JSON.stringify(rapporto));
};

export const config = { schedule: '* * * * *' };
