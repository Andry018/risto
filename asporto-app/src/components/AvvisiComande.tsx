import { useEffect } from 'react';
import { ESITO_COMANDA_EVENT, type EsitoComanda } from '../lib/OfflineSync';
import { useToast } from './Toast';

const euro = (n?: number) => `€${Number(n || 0).toFixed(2)}`;

/** Avvisi quando un salvataggio ha trovato il conto cambiato da un altro dispositivo. Sta a livello di app
 *  perché, senza rete, la risposta può arrivare quando si è già su un'altra schermata. */
export default function AvvisiComande() {
  const { addToast } = useToast();
  useEffect(() => {
    const mostra = (e: Event) => {
      const r = (e as CustomEvent<EsitoComanda>).detail;
      switch (r.esito) {
        case 'unito':
          addToast({ type: 'info', title: `${r.nome} era già aperto`, message: 'I piatti sono stati aggiunti al conto che c\'era.', duration: 5000 });
          break;
        case 'resta_aperto':
          addToast({ type: 'warning', title: `${r.nome}: conto ancora aperto`, message: `Un altro dispositivo ha aggiunto piatti. Pagati ${euro(r.importo)}, restano ${euro(r.resta)}.`, duration: 15000 });
          break;
        case 'resto':
          addToast({ type: 'warning', title: `${r.nome}: incassato di più`, message: `Il conto era cambiato da un altro dispositivo: ci sono ${euro(r.importo)} in più del dovuto.`, duration: 15000 });
          break;
        case 'gia_chiuso':
          addToast({ type: 'warning', title: `${r.nome}: conto già chiuso`, message: r.importo ? `Hai incassato ${euro(r.importo)} su un conto che un altro dispositivo aveva già chiuso: controlla che non abbiano pagato due volte.` : 'Lo ha chiuso un altro dispositivo: l\'ultima modifica non è stata salvata.', duration: r.importo ? 20000 : 10000 });
          break;
        case 'dopo_chiusura':
          addToast({ type: 'warning', title: 'Il conto era già chiuso', message: `I piatti nuovi sono su un altro conto: ${r.nome}.${r.importo ? ` Incassati ${euro(r.importo)} in più: controlla che non abbiano pagato due volte.` : ''}`, duration: r.importo ? 20000 : 15000 });
          break;
      }
    };
    window.addEventListener(ESITO_COMANDA_EVENT, mostra);
    return () => window.removeEventListener(ESITO_COMANDA_EVENT, mostra);
  }, [addToast]);
  return null;
}
