import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Ingredient, Order, Pagamento } from '../../types/entities';
import { supabase } from '../../lib/supabase';
import { newUniqueId } from '../../lib/id';
import { requireManagerPin } from '../../lib/staffAuth';
import { syncManager } from '../../lib/OfflineSync';
import { roundCents } from '../../lib/priceUtils';
import { qtyByKey } from '../../lib/orderPending';
import { carrelloPerOrdine, righeAggiunte } from '../../lib/comandaCassa';
import { baseDa, sottrai } from '../../lib/comanda';
import { scontoToOrder, type Sconto } from '../../lib/sconto';
import { splitAmount, subtractSaved } from '../../lib/splitByItems';
import { comandaNotPrintedToast } from '../../lib/lanPrint';
import { stampaComanda } from '../../lib/stampaComanda';
import { useToast } from '../Toast';
import { useConfirm } from '../ConfirmModal';
import type { PagamentoPiatti } from './usePagamenti';
import type { Conto } from './useConto';

const oraAdesso = () => new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

/** Tutto quello che la Cassa scrive: invia, chiudi, sospendi, libera e pagamento di alcuni piatti. */
export function useAzioniConto(conto: Conto, { tableId, tableName, daSala, ingredients, fetchMagazzino, onTornaInSala, onOrderFinished }: {
  tableId: string | null; tableName: string | null; daSala: boolean; ingredients: Ingredient[];
  fetchMagazzino: () => Promise<void>; onTornaInSala: () => void; onOrderFinished?: () => void;
}) {
  const { cart, activeOrderId, sconto, discountedTotal, discountRatio, giaPagato, tableAllergie, cartRef, savedItemQtysRef, baseRef, versioneRef, localUpdateRef } = conto;
  const navigate = useNavigate();
  const toast = useToast();
  const { confirm } = useConfirm();
  const [finishingOrder, setFinishingOrder] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(false);

  /** Il conto a schermo, come si salva. */
  const ordine = <S extends Order['status']>(nome: string, status: S) => ({
    nome_cliente: nome,
    orario_ritiro: oraAdesso(),
    totale: discountedTotal,
    status,
    carrello: carrelloPerOrdine(cart, ingredients),
    ...scontoToOrder(sconto),
  });

  /**
   * Chiude il conto. `incassato` = soldi presi davvero: se il conto è cresciuto mentre si pagava, il server
   * lo lascia aperto. `onIncassato` scatta appena la vendita è registrata.
   */
  const chiudiConto = async (incassato: { importo: number; metodo: Pagamento['metodo'] }, onIncassato: (totale: number) => void) => {
    if (cart.length === 0 || finishingOrder) return;

    localUpdateRef.current = true;
    setFinishingOrder(true);
    try {
      const orderData = ordine(tableName || 'POS VENDITA', 'COMPLETATO');

      if (activeOrderId) {
        versioneRef.current++;
        await syncManager.pushOrder({ ...orderData, id: activeOrderId }, {
          base: baseRef.current,
          incasso: { ...incassato, id: newUniqueId(), at: new Date().toISOString(), solo_se_aperto: true },
        });
        if (syncManager.rimastoAperto(activeOrderId)) {
          // L'avviso con quanto resta lo mostra AvvisiComande: qui si ricarica il conto vero
          versioneRef.current++;
          const { data } = await supabase!.from('ordini').select('*').eq('id', activeOrderId).eq('status', 'IN_ATTESA').maybeSingle();
          if (data) conto.resumeOrder(data as Order); else await conto.fetchExistingOrder();
          return;
        }
      } else {
        await syncManager.pushOrder(orderData);
      }
      void fetchMagazzino();

      if (tableId) {
        await syncManager.pushTableUpdate(tableId, { status: 'LIBERO', clienti: 0 }, activeOrderId ?? undefined);
      }

      onIncassato(discountedTotal);
      // Azzera anche lo sconto: al banco restava attivo per il cliente dopo
      conto.azzera();
      conto.setTableAllergie('');
      setOrderSuccess(true);
      setTimeout(() => {
        setOrderSuccess(false);
        if (daSala) navigate('/', { replace: true });
        if (onOrderFinished) onOrderFinished();
      }, 2000);
    } catch (error) {
      console.error('Error submitting POS order:', error);
      toast.addToast({ type: 'error', title: 'Errore', message: 'Errore durante la chiusura dell\'ordine.' });
    } finally {
      setFinishingOrder(false);
    }
  };

  /** Salva il conto del tavolo e manda in stampa solo i piatti nuovi. Con `stampa` false vanno sul conto e basta. */
  const inviaComanda = async (stampa = true) => {
    // Carrello vuoto: si salva solo se toglie i piatti da un conto che c'è già (tavolo senza coperti)
    if ((cart.length === 0 && !activeOrderId) || !tableId) return;

    const isUpdate = !!activeOrderId;
    const soloDifferenza = localStorage.getItem('risto_print_delta_qty') === 'true';
    // Si calcolano prima di salvare: dopo, le quantità già inviate sono quelle nuove
    const daStampare = !stampa ? [] : righeAggiunte(cart, isUpdate ? savedItemQtysRef.current : new Map(), soloDifferenza);

    localUpdateRef.current = true;
    try {
      const orderData = ordine(tableName || 'POS', 'IN_ATTESA');
      const salvato = () => {
        baseRef.current = baseDa(orderData);
        versioneRef.current++;
        conto.setSavedQtys(qtyByKey(cart));
        conto.setSavedSconto(sconto);
      };
      versioneRef.current++;
      if (isUpdate) {
        conto.setActiveOrderId(await syncManager.pushOrder({ ...orderData, id: activeOrderId }, { base: baseRef.current }));
        salvato();
      } else {
        // L'ordine appena creato diventa quello attivo: i salvataggi successivi lo aggiornano
        // invece di crearne un altro (e stampano solo le aggiunte).
        conto.setActiveOrderId(await syncManager.pushOrder(orderData));
        salvato();
        await syncManager.pushTableUpdate(tableId, { status: 'OCCUPATO' });
      }
      void fetchMagazzino();

      if (daStampare.length > 0) {
        // La cucina lavora solo sui fogli: se la comanda non esce bisogna saperlo subito.
        const { failed, reason } = await stampaComanda(daStampare, isUpdate ? `${tableName || 'Tavolo'} (AGGIUNTA)` : tableName || 'Tavolo', tableAllergie);
        if (failed.length > 0) toast.addToast(comandaNotPrintedToast(failed, reason, 'Conto salvato'));
      }

      if (!stampa) toast.addToast({ type: 'success', title: 'Sul conto, non stampati', message: `${tableName || 'Tavolo'}: la cucina non ha ricevuto niente.`, duration: 4000 });

      if (daSala) { onTornaInSala(); return; }
      setOrderSuccess(true);
      // Senza, la scritta restava fissa al posto di Invia e Chiudi Conto
      setTimeout(() => setOrderSuccess(false), 1500);
    } catch (error) {
      console.error('Error updating bill:', error);
      toast.addToast({ type: 'error', title: 'Errore', message: 'Errore durante l\'aggiornamento del conto.' });
    }
  };

  /** Cancella la comanda senza registrare la vendita: sempre con PIN e conferma. */
  const liberaTavolo = async (onLiberato: () => void) => {
    if (!tableId) return;
    if (!(await requireManagerPin('liberare il tavolo senza vendita'))) return;
    const ok = await confirm({ title: 'Libera tavolo', message: `${giaPagato > 0 ? `ATTENZIONE: su questo conto sono già stati pagati €${giaPagato.toFixed(2)}, che spariranno dai report. ` : ''}La comanda viene CANCELLATA: non resta nei report né nello storico. Se il conto è stato pagato usa invece Chiudi conto. Continuare?`, destructive: true });
    if (!ok) return;

    localUpdateRef.current = true;
    try {
      // Tutte le comande aperte del tavolo, più quella a schermo se arriva da un sospeso con altro nome
      if (tableName) await syncManager.deleteOpenOrders({ nome_cliente: tableName });
      if (activeOrderId) await syncManager.deleteOpenOrders({ id: activeOrderId });
      await syncManager.pushTableUpdate(tableId, { status: 'LIBERO', clienti: 0 });
      conto.azzera();
      conto.setTableAllergie('');
      conto.setTableClienti(0);
      onLiberato();
      setOrderSuccess(true);
      setTimeout(() => setOrderSuccess(false), 1500);
    } catch (error) {
      console.error('Error freeing table:', error);
      toast.addToast({ type: 'error', title: 'Errore', message: 'Errore durante la liberazione del tavolo.' });
    }
  };

  /** Mette il conto nei sospesi. Senza tavolo chiede un nome per ritrovarlo. */
  const sospendi = async () => {
    if (cart.length === 0 || finishingOrder) return;

    let name = tableName;
    if (!name) {
      const enteredName = prompt("Inserisci un riferimento per il conto in sospeso (es. Asporto 1, Mario...):");
      if (enteredName === null) return; // Annullato dall'utente
      name = enteredName.trim() || `Asporto #${oraAdesso()}`;
    }

    localUpdateRef.current = true;
    setFinishingOrder(true);
    try {
      const orderData = ordine(name, 'IN_ATTESA');
      if (activeOrderId) {
        await syncManager.pushOrder({ ...orderData, id: activeOrderId }, { base: baseRef.current });
      } else {
        await syncManager.pushOrder(orderData);
      }

      if (tableId) {
        await syncManager.pushTableUpdate(tableId, { status: 'OCCUPATO' });
      }

      conto.azzera();
      void fetchMagazzino();
      toast.addToast({
        type: 'success',
        title: 'Conto in Sospeso',
        message: `Conto per "${name}" salvato nei sospesi.`,
        duration: 3000,
      });
      if (daSala) navigate('/', { replace: true });
      else if (onOrderFinished) onOrderFinished();
    } catch (error) {
      console.error('Error suspending bill:', error);
      toast.addToast({ type: 'error', title: 'Errore', message: 'Errore durante il salvataggio in sospeso.' });
    } finally {
      setFinishingOrder(false);
    }
  };

  /**
   * Pagamento di una parte riuscito: i piatti pagati diventano un ordine COMPLETATO (conta negli
   * incassi e nei report), il resto rimane aperto sul tavolo.
   */
  const pagaPiatti = async (pay: PagamentoPiatti, onPagato: () => void) => {
    setFinishingOrder(true);
    localUpdateRef.current = true;
    try {
      const orario = oraAdesso();
      // Il carrello di adesso meno i pagati: mentre si pagava possono essere arrivati altri piatti
      const restano = sottrai(cartRef.current, qtyByKey(pay.paid));
      versioneRef.current++;
      await syncManager.pushOrder({
        nome_cliente: tableName || 'POS VENDITA',
        orario_ritiro: orario,
        totale: pay.amount,
        status: 'COMPLETATO' as const,
        carrello: carrelloPerOrdine(pay.paid, ingredients),
      });
      const restTotale = splitAmount(restano, ingredients, discountRatio);
      // Uno sconto in euro è già stato usato in parte: su ciò che resta vale solo la quota rimanente
      const restSconto: Sconto = sconto.tipo === 'fisso'
        ? { tipo: 'fisso', valore: roundCents(splitAmount(restano, ingredients) - restTotale) }
        : sconto;
      const carrello = carrelloPerOrdine(restano, ingredients);
      if (activeOrderId) {
        const resto = { carrello, totale: restTotale, ...scontoToOrder(restSconto) };
        await syncManager.pushOrder({ id: activeOrderId, ...resto }, { base: baseRef.current });
        baseRef.current = baseDa({ nome_cliente: baseRef.current?.nome_cliente, ...resto });
      } else {
        const resto = {
          nome_cliente: tableName || 'POS VENDITA', orario_ritiro: orario, totale: restTotale,
          status: 'IN_ATTESA' as const, carrello, ...scontoToOrder(restSconto),
        };
        conto.setActiveOrderId(await syncManager.pushOrder(resto));
        baseRef.current = baseDa(resto);
      }
      versioneRef.current++;
      conto.setCart(restano);
      conto.loadSconto(restSconto);
      conto.setSavedQtys(subtractSaved(savedItemQtysRef.current, pay.paid));
      onPagato();
      void fetchMagazzino();
      toast.addToast({ type: 'success', title: `Pagato €${pay.amount.toFixed(2)}`, message: `Restano €${restTotale.toFixed(2)} sul tavolo.`, duration: 3500 });
    } catch (error) {
      console.error('Errore pagamento parziale:', error);
      toast.addToast({ type: 'error', title: 'Errore', message: 'Pagamento parziale non registrato. Riprova.' });
    } finally {
      setFinishingOrder(false);
    }
  };

  return { finishingOrder, orderSuccess, chiudiConto, inviaComanda, liberaTavolo, sospendi, pagaPiatti };
}
