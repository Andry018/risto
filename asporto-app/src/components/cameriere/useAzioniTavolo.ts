import { useState } from 'react';
import { supabase, IS_DEMO_MODE } from '../../lib/supabase';
import { MOCK_PRODUCTS } from '../../lib/MockData';
import { syncManager } from '../../lib/OfflineSync';
import { requireManagerPin } from '../../lib/staffAuth';
import { stampaComanda } from '../../lib/stampaComanda';
import { comandaNotPrintedToast } from '../../lib/lanPrint';
import { baseDa } from '../../lib/comanda';
import { cambiaCoperti, carrelloCoperti, carrelloPerOrdine, righeAggiunte } from '../../lib/comandaCassa';
import { conCoperti, COPERTO } from '../../lib/coperti';
import { getItemKey, qtyByKey } from '../../lib/orderPending';
import { roundCents } from '../../lib/priceUtils';
import { scontoToOrder } from '../../lib/sconto';
import { parseAperturaFromNote, setAperturaInNote, clearAperturaInNote } from '../../lib/tableUtils';
import { cambiaDivisione } from '../../lib/tavoliDivisi';
import { useRearScreen } from '../../lib/rearScreen';
import { useSchermoDietro } from '../../lib/schermoDietro';
import type { CustomizedItem, Reservation, Tavolo } from '../../types/entities';
import { useConfirm } from '../ConfirmModal';
import { euro } from '../sala/ui';
import { useToast } from '../Toast';
import type { ContoCameriere } from './useContoTelefono';
import type { SalaCameriere } from './useSalaTelefono';

export type ModoSalva = 'stampa' | 'giaStampata' | 'senzaStampa';

/** Tutto quello che il telefono scrive sui tavoli: apri, invia, coperti, allergie, dividi, sposta, chiudi e libera. */
export function useAzioniTavolo(sala: SalaCameriere, conto: ContoCameriere, chiudiFoglio: () => void) {
  const { tables, products, ingredients, conti, tableApertura, setTables, setConti, setTableApertura, fetchTables, fetchReservationsForDate } = sala;
  const {
    cart, selectedTable, activeOrderId, tableDrafts, sconto, pagato, total, pending,
    savedItemQtysRef, baseRef, versioneRef, chiudendoRef, localUpdateOrdiniRef, localUpdateTavoliRef,
    setCart, setSelectedTable, setCurrentPortata, setActiveOrderId, setActiveTab, setTableDrafts, setSavedQtys, clearDraft,
  } = conto;
  const toast = useToast();
  const { confirm } = useConfirm();
  const [orderActionBusy, setOrderActionBusy] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const rearScreen = useRearScreen({ table: selectedTable?.nome ?? null, cart, total });
  useSchermoDietro({
    tavolo: selectedTable?.nome ?? null, coperti: selectedTable?.clienti || 0, allergie: selectedTable?.allergie || '',
    cart, total, ingredients, nuovi: pending.newQtyById, daInviare: pending.count,
  });

  /** Salva la nota allergie sul tavolo (DB): la vedono cassa e altri telefoni e resta dopo un ricaricamento. */
  function saveAllergie(table: Tavolo, allergie: string) {
    chiudiFoglio();
    if (allergie === (table.allergie || '')) return;
    setTables(prev => prev.map(t => t.id === table.id ? { ...t, allergie } : t));
    setSelectedTable(prev => prev && prev.id === table.id ? { ...prev, allergie } : prev);
    if (IS_DEMO_MODE) return;
    localUpdateTavoliRef.current = true;
    void syncManager.pushTableUpdate(table.id, { allergie });
  }

  /** Chiude il conto: le comande aperte diventano vendite (report e storico) e il tavolo torna libero.
   *  Per cancellare senza registrare c'è solo "Libera tavolo" in cassa, col PIN del responsabile. */
  const closeTable = async (table: Tavolo) => {
    const daInviare = selectedTable?.id === table.id
      ? pending.dirty && cart.some(i => i.categoria !== 'Servizio')
      : (tableDrafts[table.id]?.cart || []).some(i => i.categoria !== 'Servizio');
    const conto = conti[table.nome];
    const resta = conto && conto.pagato > 0 ? roundCents(conto.totale - conto.pagato) : 0;
    const ok = await confirm({
      title: `Chiudi ${table.nome}`,
      message: `Il conto${conto ? ` di ${euro(conto.totale)}` : ''} viene registrato nei report e il tavolo torna libero.`
        + (resta > 0 ? ` Attenzione: hanno già pagato ${euro(conto.pagato)}, restano ${euro(resta)} da incassare in cassa.` : '')
        + (daInviare ? ' Attenzione: ci sono modifiche mai inviate, che NON verranno registrate.' : ''),
      confirmLabel: 'Chiudi tavolo',
      cancelLabel: 'Annulla',
      destructive: true,
    });
    if (!ok) return;

    chiudendoRef.current = table.id;
    try {
      if (!IS_DEMO_MODE) await syncManager.closeTableOrders(table.nome);
      await svuotaTavolo(table);
    } finally { chiudendoRef.current = null; }
    toast.addToast({ type: 'success', title: 'Conto chiuso', message: `${table.nome} è di nuovo libero.`, duration: 2500 });
  };

  /** Riporta il tavolo a libero, dopo che le comande sono state chiuse o cancellate. */
  async function svuotaTavolo(table: Tavolo) {
    const note = clearAperturaInNote(table.note);
    clearDraft(table.id);
    setTables(prev => prev.map(t => t.id === table.id ? { ...t, status: 'LIBERO', clienti: 0, note, allergie: '' } : t));
    setTableApertura(prev => { const n = { ...prev }; delete n[table.id]; return n; });
    setConti(prev => { const n = { ...prev }; delete n[table.nome]; return n; });
    if (selectedTable?.id === table.id) {
      setSelectedTable(null);
      setCart([]);
      setActiveOrderId(null);
    }
    if (IS_DEMO_MODE) return;
    localUpdateTavoliRef.current = true;
    await syncManager.pushTableUpdate(table.id, { status: 'LIBERO', clienti: 0, note });
  }

  /** Cancella le comande aperte senza registrare la vendita: serve il PIN del responsabile. */
  const freeTable = async (table: Tavolo) => {
    if (!(await requireManagerPin('liberare il tavolo senza vendita'))) return;
    const pagati = conti[table.nome]?.pagato || 0;
    const ok = await confirm({
      title: `Libera ${table.nome}`,
      message: `${pagati > 0 ? `ATTENZIONE: su questo conto sono già stati pagati ${euro(pagati)}, che spariranno dai report. ` : ''}La comanda viene CANCELLATA: non resta nei report né nello storico. Se hanno pagato usa invece Chiudi tavolo. Continuare?`,
      confirmLabel: 'Libera tavolo',
      cancelLabel: 'Annulla',
      destructive: true,
    });
    if (!ok) return;
    chiudendoRef.current = table.id;
    try {
      if (!IS_DEMO_MODE) await syncManager.deleteOpenOrders({ nome_cliente: table.nome });
      await svuotaTavolo(table);
    } finally { chiudendoRef.current = null; }
    toast.addToast({ type: 'success', title: 'Tavolo liberato', message: `${table.nome}: comanda cancellata.`, duration: 2500 });
  };

  /** Corregge i coperti di un tavolo aperto: numero sul tavolo, riga COPERTO e totale del conto. */
  const changeCovers = async (table: Tavolo, coperti: number) => {
    chiudiFoglio();
    if (coperti === table.clienti) return;
    const copertoProd = products.find(p => p.nome === COPERTO);
    if (!IS_DEMO_MODE && supabase) {
      const { data, error } = await supabase.from('ordini').select('*').eq('nome_cliente', table.nome).eq('status', 'IN_ATTESA')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (error) {
        toast.addToast({ type: 'error', title: 'Coperti non cambiati', message: 'Controlla la connessione e riprova.', duration: 4000 });
        return;
      }
      if (data) {
        const prezzo = copertoProd?.prezzo ?? 0;
        localUpdateOrdiniRef.current = true;
        const dati = conCoperti(data, coperti, prezzo);
        await syncManager.pushOrder({ id: data.id, ...dati }, { base: baseDa(data) });
        setConti(prev => prev[table.nome] ? { ...prev, [table.nome]: { ...prev[table.nome], totale: dati.totale } } : prev);
        // La riga coperto è già salvata: non deve risultare "da inviare"
        if (selectedTable?.id === table.id) {
          const riga = [...cart, ...(copertoProd ? carrelloCoperti(copertoProd, 1) : [])].find(i => i.nome === COPERTO);
          if (riga) {
            const inviate = new Map(savedItemQtysRef.current);
            if (coperti > 0) inviate.set(getItemKey(riga), coperti); else inviate.delete(getItemKey(riga));
            setSavedQtys(inviate);
          }
          if (baseRef.current) baseRef.current = { ...baseRef.current, carrello: conCoperti(baseRef.current, coperti, prezzo).carrello };
          versioneRef.current++;
        }
      }
      localUpdateTavoliRef.current = true;
      await syncManager.pushTableUpdate(table.id, { clienti: coperti });
    }
    const aggiorna = (righe: CustomizedItem[]) => cambiaCoperti(righe, coperti, copertoProd);
    setTables(prev => prev.map(t => t.id === table.id ? { ...t, clienti: coperti } : t));
    setTableDrafts(prev => prev[table.id] ? { ...prev, [table.id]: { ...prev[table.id], cart: aggiorna(prev[table.id].cart), covers: coperti } } : prev);
    if (selectedTable?.id === table.id) {
      setCart(aggiorna);
      setSelectedTable(prev => prev && { ...prev, clienti: coperti });
    }
    toast.addToast({ type: 'success', title: 'Coperti aggiornati', message: `${table.nome}: ${coperti} ${coperti === 1 ? 'coperto' : 'coperti'}.`, duration: 2500 });
  };

  /** Apre il tavolo e passa al menu. Se era prenotato, la prenotazione risulta arrivata. */
  const openTable = async (table: Tavolo, covers: number, prenotazione?: Reservation) => {
    const nowISO = new Date().toISOString();
    const newNote = setAperturaInNote(table.note, nowISO);
    const updatedTable = { ...table, clienti: covers, status: 'OCCUPATO' as const, note: newNote, allergie: '' };
    chiudiFoglio();
    setTables(prev => prev.map(t => t.id === table.id ? updatedTable : t));
    setSelectedTable(updatedTable);
    baseRef.current = null;
    setActiveOrderId(null);
    setSavedQtys(new Map());
    setCurrentPortata('1');
    setTableApertura(prev => ({ ...prev, [table.id]: nowISO }));
    const copertoProd = products.find(p => p.nome === COPERTO) || MOCK_PRODUCTS.find(p => p.nome === COPERTO);
    setCart(copertoProd ? carrelloCoperti(copertoProd, covers) : []);
    setActiveTab('MENU');
    if (IS_DEMO_MODE) return;
    localUpdateTavoliRef.current = true;
    await syncManager.pushTableUpdate(table.id, { clienti: covers, status: 'OCCUPATO', note: newNote });
    if (!prenotazione || !supabase) return;
    const { error } = await supabase.from('prenotazioni').update({ status: 'ARRIVATA' }).eq('id', prenotazione.id);
    if (error) toast.addToast({ type: 'warning', title: 'Prenotazione da segnare', message: `Il tavolo è aperto, ma ${prenotazione.nome} non risulta ancora arrivato.` });
    void fetchReservationsForDate();
  };

  /** 6 → 6A e 6B, o il contrario: si torna alla sala, dove si vedono i tavoli nuovi. */
  const dividiTavolo = async (t: Tavolo, prenotazione?: Reservation) => {
    // Una bozza sta sull'id del tavolo: riunendo le metà quella della B andrebbe persa
    const conBozza = t.nome_intero && tables.find(x => x.nome_intero === t.nome_intero && tableDrafts[x.id]);
    if (conBozza) { toast.addToast({ type: 'warning', title: conBozza.nome, message: 'Ci sono piatti in bozza: inviali o toglili prima di riunire.', duration: 5000 }); return; }
    setTransferBusy(true);
    const r = await cambiaDivisione(t);
    await fetchTables();
    setTransferBusy(false);
    chiudiFoglio();
    toast.addToast({
      type: r.ok ? 'success' : 'warning', title: !r.ok ? t.nome : t.nome_intero ? 'Tavoli riuniti' : 'Tavolo diviso', duration: 4000,
      message: r.ok && !t.nome_intero && prenotazione ? `${r.messaggio}. ${prenotazione.nome} resta sul primo.` : r.messaggio,
    });
  };

  /** Trasferisce ordini aperti, bozza e coperti dal tavolo sorgente al tavolo destinazione. */
  const handleTransferTable = async (from: Tavolo, to: Tavolo) => {
    if (to.status !== 'LIBERO') {
      toast.addToast({ type: 'error', title: 'Trasferimento non riuscito', message: `${to.nome} non è libero`, duration: 3000 });
      return;
    }
    setTransferBusy(true);
    try {
      let movedOrders = 0;
      if (!IS_DEMO_MODE && supabase) {
        const { data: orders } = await supabase
          .from('ordini')
          .select('*')
          .eq('nome_cliente', from.nome)
          .eq('status', 'IN_ATTESA');
        localUpdateOrdiniRef.current = true;
        localUpdateTavoliRef.current = true;
        if (orders && orders.length > 0) {
          for (const order of orders) {
            await syncManager.pushOrder({ id: order.id, nome_cliente: to.nome }, { base: baseDa(order) });
          }
          movedOrders = orders.length;
        }
        const apertura = tableApertura[from.id] || parseAperturaFromNote(from.note);
        await syncManager.pushTableUpdate(from.id, { status: 'LIBERO', clienti: 0, note: clearAperturaInNote(from.note) });
        await syncManager.pushTableUpdate(to.id, {
          status: 'OCCUPATO',
          clienti: from.clienti ?? 2,
          note: apertura ? setAperturaInNote(to.note, apertura) : to.note,
          ...(from.allergie ? { allergie: from.allergie } : {}),
        });
      }

      const apertura = tableApertura[from.id] || parseAperturaFromNote(from.note);
      setTables(prev => prev.map(t => {
        if (t.id === from.id) return { ...t, status: 'LIBERO' as const, clienti: 0, note: clearAperturaInNote(t.note), allergie: '' };
        if (t.id === to.id) return { ...t, allergie: from.allergie || '', status: 'OCCUPATO' as const, clienti: from.clienti ?? 2, note: apertura ? setAperturaInNote(t.note, apertura) : t.note };
        return t;
      }));
      setTableApertura(prev => {
        const next = { ...prev };
        delete next[from.id];
        if (apertura) next[to.id] = apertura;
        return next;
      });
      setTableDrafts(prev => {
        const next = { ...prev };
        if (next[from.id]) {
          next[to.id] = next[from.id];
          delete next[from.id];
        }
        return next;
      });
      setConti(prev => { const n = { ...prev }; if (n[from.nome]) { n[to.nome] = n[from.nome]; delete n[from.nome]; } return n; });
      if (selectedTable?.id === from.id) {
        setSelectedTable(null);
        setCart([]);
        setActiveOrderId(null);
      }
      toast.addToast({
        type: 'success',
        title: 'Tavolo trasferito',
        message: `${from.nome} → ${to.nome}${movedOrders > 0 ? ` (${movedOrders} ${movedOrders > 1 ? 'comande spostate' : 'comanda spostata'})` : ''}`,
        duration: 3500,
      });
    } catch (error) {
      console.error('Transfer failed:', error);
      toast.addToast({ type: 'error', title: 'Trasferimento non riuscito', message: 'Controlla la connessione e riprova', duration: 4000 });
    } finally {
      localUpdateOrdiniRef.current = false;
      localUpdateTavoliRef.current = false;
      chiudiFoglio();
      setTransferBusy(false);
    }
  };

  /**
   * Salva la comanda e manda in stampa le novità. `giaStampata`: esce già da un'altra parte, si salva soltanto.
   * `senzaStampa`: i piatti vanno sul conto e risultano inviati, ma la cucina non riceve il foglio.
   */
  const saveOrder = async (modo: ModoSalva = 'stampa') => {
    const skipPrint = modo !== 'stampa';
    // Carrello vuoto: si salva solo se toglie i piatti da un conto che c'è già (tavolo senza coperti)
    if (!selectedTable || (cart.length === 0 && !activeOrderId) || orderActionBusy) return;

    if (IS_DEMO_MODE) {
      toast.addToast({ type: 'info', title: 'Demo', message: 'Comanda simulata (Modalità Demo)' });
      clearDraft(selectedTable.id);
      setCart([]);
      setSelectedTable(null);
      return;
    }

    localUpdateOrdiniRef.current = true;
    setOrderActionBusy(true);

    const isUpdate = !!activeOrderId;
    const printDeltaQty = localStorage.getItem('risto_print_delta_qty') === 'true';

    // Prima volta: tutti i piatti. Poi solo le novità
    const printItems = skipPrint ? [] : isUpdate ? righeAggiunte(cart, savedItemQtysRef.current, printDeltaQty) : cart.filter(i => i.categoria !== 'Servizio');

    try {
      const orderData = {
        nome_cliente: selectedTable.nome,
        orario_ritiro: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
        totale: total,
        status: 'IN_ATTESA' as const,
        carrello: carrelloPerOrdine(cart, ingredients),
      };

      const salvato = () => {
        baseRef.current = baseDa({ ...orderData, ...scontoToOrder(sconto) });
        versioneRef.current++;
        setSavedQtys(qtyByKey(cart));
      };
      versioneRef.current++;
      if (isUpdate) {
        setActiveOrderId(await syncManager.pushOrder({ ...orderData, id: activeOrderId }, { base: baseRef.current }));
        salvato();
      } else {
        const nowISO = new Date().toISOString();
        // Da qui in poi i salvataggi aggiornano QUESTO ordine (senza, il secondo AGGIORNA creava un
        // ordine duplicato e ristampava tutta la comanda se l'evento realtime non era ancora arrivato)
        setActiveOrderId(await syncManager.pushOrder(orderData));
        salvato();
        localUpdateTavoliRef.current = true;
        const newNote = setAperturaInNote(selectedTable.note, nowISO);
        await syncManager.pushTableUpdate(selectedTable.id, { status: 'OCCUPATO', note: newNote });
        setTableApertura(prev => ({ ...prev, [selectedTable.id]: nowISO }));
        setTables(prev => prev.map(t => t.id === selectedTable.id ? { ...t, note: newNote } : t));
        setSelectedTable(prev => prev ? { ...prev, note: newNote } : prev);
      }

      if (!skipPrint && printItems.length > 0) {
        const label = isUpdate ? `${selectedTable.nome} (AGGIUNTA)` : selectedTable.nome;
        // La cucina lavora solo sui fogli: se la comanda non esce bisogna saperlo subito.
        const { failed, reason } = await stampaComanda(printItems, label, selectedTable.allergie);
        if (failed.length > 0) toast.addToast(comandaNotPrintedToast(failed, reason, 'Comanda salvata'));
      }

      clearDraft(selectedTable.id);
      setActiveTab('RIEPILOGO');
      setConti(prev => ({ ...prev, [selectedTable.nome]: { piatti: cart.filter(i => i.nome !== COPERTO).reduce((s, i) => s + i.quantity, 0), totale: total, pagato } }));
      if (!skipPrint) toast.addToast({ type: 'success', title: printItems.length ? 'Comanda inviata' : 'Conto aggiornato', message: selectedTable.nome, duration: 2000 });
      if (modo === 'senzaStampa') toast.addToast({ type: 'success', title: 'Sul conto, non stampati', message: `${selectedTable.nome}: la cucina non ha ricevuto niente.`, duration: 4000 });
      else rearScreen.pulse('saved');
    } catch {
      localUpdateOrdiniRef.current = false;
      localUpdateTavoliRef.current = false;
      toast.addToast({ type: 'error', title: 'Errore', message: 'Salvataggio comanda fallito' });
    } finally {
      setOrderActionBusy(false);
    }
  };

  return { orderActionBusy, transferBusy, saveOrder, saveAllergie, closeTable, freeTable, changeCovers, openTable, dividiTavolo, handleTransferTable };
}
