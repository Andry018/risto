import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '../../lib/supabase';
import { MOCK_PRODUCTS } from '../../lib/MockData';
import { newUniqueId } from '../../lib/id';
import { syncManager } from '../../lib/OfflineSync';
import { baseDa, nonInviati, riallinea, type BaseComanda } from '../../lib/comanda';
import { carrelloCoperti, carrelloDaOrdine } from '../../lib/comandaCassa';
import { giaPagato } from '../../lib/conto';
import { qtyByKey, computePending } from '../../lib/orderPending';
import { calculateItemPrice, roundCents } from '../../lib/priceUtils';
import { applySconto, scontoFromOrder, NESSUNO_SCONTO, type Sconto } from '../../lib/sconto';
import { confirmedFor, pickReservation } from '../../lib/tableReservations';
import type { CustomizedItem, Portata, Product, Reservation, Tavolo } from '../../types/entities';
import { useToast } from '../Toast';
import type { SalaCameriere } from './useSalaTelefono';

/** Comanda lasciata a metà. `inviati` = quantità già sul conto quando è stata messa da parte: riaprendola si
 *  capisce cosa è davvero nuovo, anche se nel frattempo il conto è cambiato. */
interface Bozza { cart: CustomizedItem[]; covers: number; inviati: Map<string, number> }

/**
 * Il tavolo aperto sul telefono: carrello, bozze e com'era il conto l'ultima volta che è stato salvato.
 * Lo carica, lo tiene allineato agli altri dispositivi e lo modifica a schermo.
 * Le scritture (invia, apri, chiudi, sposta…) stanno in `useAzioniTavolo`.
 */
export function useContoTelefono(sala: SalaCameriere, onApri: (tavolo: Tavolo, coperti: number, prenotazione?: Reservation) => void) {
  const { products, ingredients, reservations, setTables, fetchProducts, fetchIngredients } = sala;
  const toast = useToast();
  const [cart, setCart] = useState<CustomizedItem[]>([]);
  const [selectedTable, setSelectedTable] = useState<Tavolo | null>(null);
  const [currentPortata, setCurrentPortata] = useState<Portata>('1');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'MENU' | 'RIEPILOGO'>('MENU');
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [tableDrafts, setTableDrafts] = useState<Record<string, Bozza>>({});
  /** Sconto messo dalla cassa sull'ordine: qui non si modifica, ma va rispettato nei totali */
  const [sconto, setSconto] = useState<Sconto>(NESSUNO_SCONTO);
  /** Parti di conto già pagate in cassa (conto diviso) */
  const [pagato, setPagato] = useState(0);

  const lastMenuFetchRef = useRef(0);
  const productsRef = useRef(products);
  const ingredientsRef = useRef(ingredients);
  const selectedTableRef = useRef(selectedTable);
  /** Flag separati per sopprimere il toast "aggiornato dalla cassa" solo per l'evento realtime
   *  generato dalla propria scrittura, evitando che un evento sulla tabella ordini consumi
   *  (o venga consumato da) un flag pensato per la tabella tavoli, o viceversa. */
  const localUpdateOrdiniRef = useRef(false);
  const localUpdateTavoliRef = useRef(false);
  const savedItemQtysRef = useRef<Map<string, number>>(new Map());
  /** Copia in stato delle quantità già inviate: serve a disegnare "NUOVO" e il conteggio sul pulsante INVIA. */
  const [savedQtys, setSavedQtysState] = useState<Map<string, number>>(new Map());
  const setSavedQtys = (m: Map<string, number>) => { savedItemQtysRef.current = m; setSavedQtysState(m); };
  const cartRef = useRef<CustomizedItem[]>(cart);
  /** Il conto come l'ha il server (o come l'abbiamo appena salvato): i salvataggi mandano la differenza da qui */
  const baseRef = useRef<BaseComanda | null>(null);
  /** Cresce a ogni salvataggio: una lettura partita prima ha dati vecchi e non va applicata */
  const versioneRef = useRef(0);
  /** Un aggiornamento è arrivato mentre c'erano comande in coda: si rilegge appena sono partite */
  const daRileggereRef = useRef(false);
  /** Tavolo che stiamo chiudendo noi: i piatti non inviati sono già stati segnalati nella conferma */
  const chiudendoRef = useRef<string | null>(null);

  /**
   * Carica ordine IN_ATTESA dal DB e aggiorna carrello (anche da eventi Realtime).
   * keepCart: bozza ripristinata. Con modifiche non inviate il carrello non si sostituisce mai: ci entra
   * quello che hanno cambiato gli altri e il resto rimane da inviare.
   */
  async function loadOpenOrderForTable(table: Tavolo, opts: { keepCart?: boolean; skipIfDirty?: boolean } = {}): Promise<boolean> {
    if (IS_DEMO_MODE || !supabase) return false;
    // Con comande ancora da spedire il server è indietro: rileggere adesso le farebbe sparire dallo schermo
    if (opts.skipIfDirty && syncManager.comandaInCoda(table.nome)) { daRileggereRef.current = true; return true; }
    daRileggereRef.current = false;
    const versione = versioneRef.current;
    const prods = productsRef.current;
    const ings = ingredientsRef.current;

    const { data, error: errLettura } = await supabase
      .from('ordini')
      .select('*')
      .eq('nome_cliente', table.nome)
      .eq('status', 'IN_ATTESA')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    // Se nel frattempo l'utente ha selezionato un altro tavolo, non applicare questo risultato:
    // eviterebbe di popolare il carrello con i dati del tavolo sbagliato.
    if (selectedTableRef.current?.id !== table.id) return false;
    // Senza risposta non si sa se il conto c'è: si tiene quello a schermo
    if (errLettura && (opts.skipIfDirty || opts.keepCart)) return true;
    if (opts.skipIfDirty && versione !== versioneRef.current) return loadOpenOrderForTable(table, opts);

    if (data) {
      setActiveOrderId(data.id);
      baseRef.current = baseDa(data);
      const mappedCart = carrelloDaOrdine(data, prods, ings);
      const daInviare = opts.keepCart || (opts.skipIfDirty && hasUnsavedChanges());
      if (daInviare) setCart(riallinea(cartRef.current, savedItemQtysRef.current, mappedCart));
      setSavedQtys(qtyByKey(mappedCart));
      setSconto(scontoFromOrder(data));
      setPagato(giaPagato(data));
      if (daInviare) return true;
      setCart(mappedCart);
      setActiveTab('RIEPILOGO');
      return true;
    } else {
      // Nessun ordine sul server. Se arriviamo da un evento realtime (skipIfDirty) e il carrello ha
      // righe non ancora inviate, NON svuotarlo: succede subito dopo l'apertura del tavolo, quando
      // il salvataggio di stato/coperti genera un evento su `tavoli` mentre il carrello contiene solo
      // la riga COPERTO appena aggiunta (che altrimenti sparirebbe e mancherebbe nel pre-conto).
      if (opts.skipIfDirty && hasUnsavedChanges()) return false;
      // Bozza di un conto che non c'è più: quello che era già stato inviato è già stato pagato
      if (opts.keepCart) setCart(nonInviati(cartRef.current, savedItemQtysRef.current));
      baseRef.current = null;
      setActiveOrderId(null);
      setSavedQtys(new Map());
      setSconto(NESSUNO_SCONTO);
      setPagato(0);
      if (opts.keepCart) return false;
      setCart([]);
      setActiveTab('MENU');
      return false;
    }
  }

  const loadOpenOrderForTableRef = useRef(loadOpenOrderForTable);
  // Letture asincrone ed eventi realtime devono vedere lo stato di adesso, non quello di quando sono partiti
  useLayoutEffect(() => {
    productsRef.current = products;
    ingredientsRef.current = ingredients;
    selectedTableRef.current = selectedTable;
    cartRef.current = cart;
    loadOpenOrderForTableRef.current = loadOpenOrderForTable;
  });

  useEffect(() => {
    const handleSyncChange = () => {
      setPendingSyncCount(syncManager.getPendingCount());
      if (daRileggereRef.current && selectedTableRef.current) void loadOpenOrderForTableRef.current(selectedTableRef.current, { skipIfDirty: true });
    };
    window.addEventListener('sync-status-changed', handleSyncChange);
    return () => window.removeEventListener('sync-status-changed', handleSyncChange);
  }, []);

  /** true se il carrello differisce dall'ultimo salvataggio (stesse chiavi del delta di stampa) */
  function hasUnsavedChanges(): boolean {
    const current = qtyByKey(cartRef.current);
    const saved = savedItemQtysRef.current;
    if (current.size !== saved.size) return true;
    for (const [key, qty] of current) {
      if (saved.get(key) !== qty) return true;
    }
    return false;
  }

  /** Il conto è stato chiuso da un altro dispositivo: i piatti non ancora inviati restano come bozza sul tavolo. */
  function mettiDaParte(t: Tavolo) {
    if (chiudendoRef.current === t.id) return;
    const restano = nonInviati(cartRef.current, savedItemQtysRef.current);
    if (!restano.some(i => i.categoria !== 'Servizio')) return;
    setTableDrafts(prev => ({ ...prev, [t.id]: { cart: restano, covers: t.clienti || 2, inviati: new Map() } }));
    toast.addToast({ type: 'warning', title: 'Piatti non inviati', message: `Restano in bozza su ${t.nome}: riaprilo per inviarli.`, duration: 10000 });
  }

  /** Torna alla mappa: bozza solo se ci sono modifiche non salvate, altrimenti niente (e via bozze vecchie) */
  function leaveTable() {
    if (!selectedTable) return;
    if (cart.length > 0 && hasUnsavedChanges()) {
      saveDraft(selectedTable.id, cart, selectedTable.clienti || 2, savedItemQtysRef.current);
    } else {
      clearDraft(selectedTable.id);
    }
    setSelectedTable(null);
  }

  /** Tavolo occupato: aggiorna carrello se ordine o riga tavolo cambiano (es. da tablet POS). */
  useEffect(() => {
    if (!selectedTable || IS_DEMO_MODE || !supabase) return;
    if (selectedTable.status !== 'OCCUPATO') return;

    const sb = supabase;
    const t = selectedTable;

    const ordiniCh = sb
      .channel(`waiter-realtime-ordini-${t.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ordini',
          filter: `nome_cliente=eq.${t.nome}`,
        },
        (payload) => {
          if (!localUpdateOrdiniRef.current) {
            const newStatus = (payload.new as { status?: string })?.status;
            if (newStatus === 'COMPLETATO') {
              toast.addToast({
                type: 'success',
                title: 'Conto chiuso dalla cassa',
                message: `Il conto del ${t.nome} è stato chiuso dal POS`,
                duration: 4000,
              });
              mettiDaParte(t);
              setSelectedTable(null);
              return;
            }
            toast.addToast({
              type: 'info',
              title: 'Ordine aggiornato dalla cassa',
              message: payload.eventType === 'INSERT' ? 'Nuovo ordine dal POS' : 'Modifiche ricevute dal POS',
              duration: 3000,
            });
          }
          localUpdateOrdiniRef.current = false;
          const cur = selectedTableRef.current;
          if (cur?.id === t.id && cur.status === 'OCCUPATO') {
            void loadOpenOrderForTableRef.current(cur, { skipIfDirty: true });
          }
        }
      )
      .subscribe();

    const tavoliCh = sb
      .channel(`waiter-realtime-tavoli-${t.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tavoli',
          filter: `id=eq.${t.id}`,
        },
        (payload) => {
          const row = payload.new as Partial<Tavolo> & { id?: string };
          if (!row?.id) return;
          if (!localUpdateTavoliRef.current && row.status === 'LIBERO') {
            toast.addToast({
              type: 'info',
              title: 'Tavolo liberato',
              message: `${t.nome} è stato liberato dalla cassa`,
              duration: 4000,
            });
            mettiDaParte(t);
            setSelectedTable(null);
            return;
          }
          localUpdateTavoliRef.current = false;
          const merged = { ...t, ...row } as Tavolo;
          setSelectedTable((prev) => (prev && prev.id === row.id ? { ...prev, ...row } as Tavolo : prev));
          void loadOpenOrderForTableRef.current(merged, { skipIfDirty: true });
        }
      )
      .subscribe();

    return () => {
      sb.removeChannel(ordiniCh);
      sb.removeChannel(tavoliCh);
    };
  }, [selectedTable?.id, selectedTable?.nome, selectedTable?.status, toast]);

  const saveDraft = useCallback((tableId: string, cartItems: CustomizedItem[], covers: number, inviati: Map<string, number>) => {
    if (cartItems.length > 0) {
      setTableDrafts(prev => ({ ...prev, [tableId]: { cart: cartItems, covers, inviati } }));
    }
  }, []);

  const clearDraft = useCallback((tableId: string) => {
    setTableDrafts(prev => {
      const next = { ...prev };
      delete next[tableId];
      return next;
    });
  }, []);

  /** Tocco su un tavolo: riprende la bozza, apre il conto, oppure chiede i coperti se il tavolo non è aperto. */
  const selectTable = async (table: Tavolo) => {
    setSconto(NESSUNO_SCONTO);
    setPagato(0);
    const draft = tableDrafts[table.id];

    // Restore draft for any table status
    if (draft && draft.cart.length > 0) {
      setSelectedTable(table);
      const libero = table.status === 'LIBERO';
      const righe = libero ? nonInviati(draft.cart, draft.inviati) : draft.cart;
      cartRef.current = righe;
      setCart(righe);
      baseRef.current = null;
      setActiveOrderId(null);
      setSavedQtys(libero ? new Map() : draft.inviati);
      setActiveTab('RIEPILOGO');
      clearDraft(table.id);
      // Se il tavolo ha già un ordine salvato, recupera id e quantità salvate senza toccare la bozza:
      // così il salvataggio aggiorna l'ordine esistente e stampa solo le novità
      if (table.status !== 'LIBERO') void loadOpenOrderForTable(table, { keepCart: true });
      if (table.status === 'LIBERO') {
        const covers = draft.covers || table.clienti || 2;
        const updatedTable = { ...table, status: 'OCCUPATO' as const, clienti: covers };
        setTables(prev => prev.map(t => t.id === table.id ? updatedTable : t));
        setSelectedTable(updatedTable);
      }
      return;
    }

    if (table.status !== 'OCCUPATO') {
      const prenotazione = pickReservation(confirmedFor(reservations, table.id));
      onApri(table, (table.status === 'PRENOTATO' && prenotazione?.persone) || 2, table.status === 'PRENOTATO' ? prenotazione : undefined);
      return;
    }

    setSelectedTable(table);
    setCart([]);
    baseRef.current = null;
    setActiveOrderId(null);
    setSavedQtys(new Map());
    setActiveTab('RIEPILOGO');
    setCurrentPortata('1');
    (async () => {
      const hadOrder = await loadOpenOrderForTable(table);
      if (selectedTableRef.current?.id !== table.id) return;
      if (!hadOrder) {
        const copertoProd = products.find(p => p.nome === 'COPERTO') || MOCK_PRODUCTS.find(p => p.nome === 'COPERTO');
        if (copertoProd) {
          setCart(carrelloCoperti(copertoProd, table.clienti || 2));
        }
        setActiveTab('MENU');
      }
    })();
  };

  const addToCart = (product: Product) => {
    try { navigator.vibrate?.(12); } catch { /* non supportato */ }
    const now = Date.now();
    if (now - lastMenuFetchRef.current > 15_000) {
      lastMenuFetchRef.current = now;
      void fetchProducts();
      void fetchIngredients();
    }
    setCart(prev => {
      const existingIdx = prev.findIndex(item =>
        item.id === product.id &&
        item.portata === currentPortata &&
        item.addedIngredients.length === 0 &&
        item.removedIngredients.length === 0 &&
        !item.notes
      );
      if (existingIdx > -1) {
        const newCart = [...prev];
        newCart[existingIdx] = { ...newCart[existingIdx], quantity: newCart[existingIdx].quantity + 1 };
        return newCart;
      }
      return [...prev, { ...product, quantity: 1, addedIngredients: [], removedIngredients: [], notes: '', uniqueId: newUniqueId(), portata: currentPortata }];
    });
  };

  /** Toglie un pezzo non ancora inviato di questo piatto, in questa uscita: per correggere un tocco di troppo. */
  const removeOneOfProduct = (product: Product) => {
    const riga = [...cart].reverse().find(i => i.id === product.id && i.portata === currentPortata && !i.notes
      && i.addedIngredients.length === 0 && i.removedIngredients.length === 0 && (pending.newQtyById.get(i.uniqueId) || 0) > 0);
    if (riga) togli(riga, 1);
  };

  const togli = (item: CustomizedItem, pezzi: number) => setCart(prev => prev.flatMap(i => {
    if (i.uniqueId !== item.uniqueId) return [i];
    return i.quantity > pezzi ? [{ ...i, quantity: i.quantity - pezzi }] : [];
  }));

  /** Il piatto personalizzato: sostituisce la sua riga, oppure ne aggiunge una. */
  const saveCustomization = (item: CustomizedItem) => {
    setCart(prev => {
      const existingIdx = prev.findIndex(i => i.uniqueId === item.uniqueId);
      if (existingIdx > -1) {
        const newCart = [...prev];
        newCart[existingIdx] = item;
        return newCart;
      }
      return [...prev, item];
    });
  };

  const removeFromCart = (uniqueId: string) => {
    setCart(prev => prev.filter(i => i.uniqueId !== uniqueId));
  };

  const addPaninoToCart = (item: CustomizedItem) => {
    setCart(prev => [...prev, item]);
  };

  /** Due mezze pizze: quella personalizzata e la compagna, legate dalla nota. */
  const addDuetto = (item: CustomizedItem, pairedId: string) => {
    const product = products.find(p => p.id === pairedId);
    if (!product) return;
    const pairedItem: CustomizedItem = {
      ...product,
      quantity: 1,
      addedIngredients: [],
      removedIngredients: [],
      notes: `DUETTO CON: ${item.nome}`,
      uniqueId: newUniqueId(),
      portata: item.portata ?? currentPortata,
    };
    setCart(prev => [...prev.filter(i => i.uniqueId !== item.uniqueId), item, pairedItem]);
  };

  const fullTotal = roundCents(cart.reduce((sum, item) => sum + calculateItemPrice(item, ingredients), 0));
  const total = applySconto(fullTotal, sconto);
  /** Cosa non è ancora stato inviato in cucina (per il pulsante INVIA e le etichette "NUOVO"). */
  const pending = computePending(cart, savedQtys, ingredients);

  return {
    cart, selectedTable, currentPortata, activeOrderId, activeTab, pendingSyncCount, tableDrafts, sconto, pagato, fullTotal, total, pending,
    savedItemQtysRef, baseRef, versioneRef, chiudendoRef, localUpdateOrdiniRef, localUpdateTavoliRef,
    setCart, setSelectedTable, setCurrentPortata, setActiveOrderId, setActiveTab, setTableDrafts, setSavedQtys,
    clearDraft, selectTable, leaveTable,
    addToCart, removeOneOfProduct, togli, saveCustomization, removeFromCart, addPaninoToCart, addDuetto,
  };
}

export type ContoCameriere = ReturnType<typeof useContoTelefono>;
