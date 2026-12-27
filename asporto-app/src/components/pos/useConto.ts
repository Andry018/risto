import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '../../lib/supabase';
import { MOCK_PRODUCTS, MOCK_TABLES } from '../../lib/MockData';
import { newUniqueId } from '../../lib/id';
import { syncManager } from '../../lib/OfflineSync';
import { calculateItemPrice, roundCents } from '../../lib/priceUtils';
import { computePending, qtyByKey } from '../../lib/orderPending';
import { carrelloCoperti, carrelloDaOrdine } from '../../lib/comandaCassa';
import { giaPagato as sommaPagamenti } from '../../lib/conto';
import { baseDa, riallinea, type BaseComanda } from '../../lib/comanda';
import { applySconto, sameSconto, scontoFromOrder, NESSUNO_SCONTO, type Sconto } from '../../lib/sconto';
import type { CustomizedItem, Ingredient, Order, Portata, Product } from '../../types/entities';
import { useToast } from '../Toast';

/**
 * Il conto aperto in Cassa: carrello, sconto, allergie e com'era l'ultima volta che è stato salvato.
 * Lo carica, lo tiene allineato agli altri dispositivi e lo modifica a schermo.
 * Le scritture (invia, chiudi, sospendi, libera) stanno in `useAzioniConto`.
 */
export function useConto({ tableId, tableName, orderId, daSala, products, ingredients, onRiepilogo, onCaricato }: {
  tableId: string | null; tableName: string | null; orderId: string | null; daSala: boolean;
  products: Product[]; ingredients: Ingredient[];
  /** Il tavolo ha già un conto: si apre il riepilogo */
  onRiepilogo: () => void;
  /** Un conto è stato ripreso da un elenco */
  onCaricato: () => void;
}) {
  const toast = useToast();
  const [cart, setCart] = useState<CustomizedItem[]>([]);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [tableClienti, setTableClienti] = useState(0);
  const [sconto, setSconto] = useState<Sconto>(NESSUNO_SCONTO);
  /** Sconto già salvato sull'ordine: se quello a schermo è diverso ci sono modifiche da salvare. */
  const [savedSconto, setSavedScontoState] = useState<Sconto>(NESSUNO_SCONTO);
  /** Quanto è già stato pagato di questo conto (diviso dalla Sala) */
  const [giaPagato, setGiaPagato] = useState(0);
  /** Nota allergie scritta dal cameriere sul tavolo */
  const [tableAllergie, setTableAllergie] = useState('');
  /** Uscita in cui vanno i piatti che si aggiungono */
  const [currentPortata, setCurrentPortata] = useState<Portata>('1');
  /** Quantità già inviate in cucina, anche come stato: servono per "NUOVO" e per il pulsante INVIA. */
  const [savedQtys, setSavedQtysState] = useState<Map<string, number>>(new Map());

  const productsRef = useRef(products);
  const ingredientsRef = useRef(ingredients);
  /** true = il prossimo evento realtime è l'eco di una scrittura nostra: niente avviso */
  const localUpdateRef = useRef(false);
  const savedItemQtysRef = useRef<Map<string, number>>(new Map());
  const cartRef = useRef<CustomizedItem[]>(cart);
  const scontoRef = useRef<Sconto>(sconto);
  const savedScontoRef = useRef<Sconto>(NESSUNO_SCONTO);
  /** Il conto come l'ha il server (o come l'abbiamo appena salvato): i salvataggi mandano la differenza da qui */
  const baseRef = useRef<BaseComanda | null>(null);
  /** Cresce a ogni salvataggio: una lettura partita prima ha dati vecchi e non va applicata */
  const versioneRef = useRef(0);
  /** Un aggiornamento è arrivato mentre c'erano comande in coda: si rilegge appena sono partite */
  const daRileggereRef = useRef(false);

  function setSavedQtys(m: Map<string, number>) { savedItemQtysRef.current = m; setSavedQtysState(m); }

  function setSavedSconto(s: Sconto) { savedScontoRef.current = s; setSavedScontoState(s); }

  /** true se il carrello differisce dall'ultimo salvataggio (stesse chiavi usate per il delta di stampa) */
  function hasUnsavedChanges(): boolean {
    const current = qtyByKey(cartRef.current);
    const saved = savedItemQtysRef.current;
    if (current.size !== saved.size) return true;
    for (const [key, qty] of current) {
      if (saved.get(key) !== qty) return true;
    }
    return !sameSconto(scontoRef.current, savedScontoRef.current);
  }

  /** Imposta lo sconto a schermo come già salvato (caricato da un ordine, o azzerato a fine conto). */
  function loadSconto(s: Sconto, pagato = 0) {
    setGiaPagato(pagato);
    setSconto(s);
    setSavedSconto(s);
  }

  /** Conto finito o messo via: schermo pronto per il prossimo. */
  function azzera() {
    baseRef.current = null;
    versioneRef.current++;
    setActiveOrderId(null);
    setSavedQtys(new Map());
    setCart([]);
    loadSconto(NESSUNO_SCONTO);
  }

  async function fetchTableAllergie() {
    if (IS_DEMO_MODE || !supabase || !tableId) { setTableAllergie(''); return; }
    const { data } = await supabase.from('tavoli').select('allergie, clienti').eq('id', tableId).maybeSingle();
    if (data) { setTableAllergie(data.allergie || ''); setTableClienti(data.clienti || 0); }
  }

  async function fetchExistingOrder(force = true) {
    if (IS_DEMO_MODE) {
      const mockTable = MOCK_TABLES.find(t => t.id === tableId || t.nome === tableName);
      if (mockTable) {
        setTableClienti(mockTable.clienti || 0);
        if (mockTable.clienti > 0) {
          const copertoProd = MOCK_PRODUCTS.find(p => p.nome === 'COPERTO');
          if (copertoProd) {
            setCart(carrelloCoperti(copertoProd, mockTable.clienti));
          }
        }
      }
      setCurrentPortata('1');
      return;
    }
    if (!supabase) return;
    // Con comande ancora da spedire il server è indietro: rileggere adesso le farebbe sparire dallo schermo
    if (!force && syncManager.comandaInCoda(tableName || '', activeOrderId)) { daRileggereRef.current = true; return; }
    daRileggereRef.current = false;
    const versione = versioneRef.current;
    const { data: order, error: errLettura } = await supabase
      .from('ordini')
      .select('*')
      .eq('nome_cliente', tableName)
      .eq('status', 'IN_ATTESA')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    // Senza risposta non si sa se il conto c'è: meglio tenere quello a schermo che mostrare un tavolo vuoto
    if (errLettura && !force) return;
    if (!force && versione !== versioneRef.current) { void fetchExistingOrderRef.current(false); return; }

    if (order) {
      setActiveOrderId(order.id);
      baseRef.current = baseDa(order);
      const mappedCart = carrelloDaOrdine(order, productsRef.current, ingredientsRef.current);
      if (!force && hasUnsavedChanges()) {
        // Entrano le modifiche dell'altro dispositivo, le nostre restano da inviare
        setCart(riallinea(cartRef.current, savedItemQtysRef.current, mappedCart));
        setSavedQtys(qtyByKey(mappedCart));
        if (sameSconto(scontoRef.current, savedScontoRef.current)) loadSconto(scontoFromOrder(order), sommaPagamenti(order));
        else { setSavedSconto(scontoFromOrder(order)); setGiaPagato(sommaPagamenti(order)); }
        return;
      }
      setCart(mappedCart);
      setSavedQtys(qtyByKey(mappedCart));
      loadSconto(scontoFromOrder(order), sommaPagamenti(order));
      if (mappedCart.length > 0 && !daSala) onRiepilogo();
    } else if (tableId) {
      // Nessun ordine sul server: da un evento realtime (force=false) non sovrascrivere un carrello
      // con piatti non ancora inviati, altrimenti resterebbe solo la riga COPERTO.
      if (!force && hasUnsavedChanges()) return;
      baseRef.current = null;
      loadSconto(NESSUNO_SCONTO);
      const { data: table } = await supabase.from('tavoli').select('clienti').eq('id', tableId).single();
      if (table) {
        setTableClienti(table.clienti || 0);
        if (table.clienti > 0) {
          const { data: prods } = await supabase.from('prodotti').select('*').eq('nome', 'COPERTO').maybeSingle();
          const copertoProd = prods || MOCK_PRODUCTS.find(p => p.nome === 'COPERTO');

          if (copertoProd) {
            const initialCart = carrelloCoperti(copertoProd, table.clienti);
            setCart(initialCart);
            setSavedQtys(qtyByKey(initialCart));
          }
        }
      }
      setCurrentPortata('1');
    }
  }

  const fetchExistingOrderRef = useRef(fetchExistingOrder);
  // Letture asincrone ed eventi realtime devono vedere lo stato di adesso, non quello di quando sono partiti
  useLayoutEffect(() => {
    scontoRef.current = sconto;
    productsRef.current = products;
    ingredientsRef.current = ingredients;
    cartRef.current = cart;
    fetchExistingOrderRef.current = fetchExistingOrder;
  });

  const resumeOrder = (order: Order) => {
    setActiveOrderId(order.id);
    baseRef.current = baseDa(order);
    const mappedCart = carrelloDaOrdine(order, productsRef.current, ingredientsRef.current);
    setCart(mappedCart);
    setSavedQtys(qtyByKey(mappedCart));
    loadSconto(scontoFromOrder(order), sommaPagamenti(order));
    onCaricato();
    toast.addToast({
      type: 'success',
      title: 'Conto caricato',
      message: `Caricato l'ordine di "${order.nome_cliente}"`,
      duration: 3000,
    });
  };

  useEffect(() => {
    setCurrentPortata('1');
  }, [tableId, tableName]);

  useEffect(() => {
    const handleSyncChange = () => {
      setPendingSyncCount(syncManager.getPendingCount());
      if (daRileggereRef.current) void fetchExistingOrderRef.current(false);
    };
    window.addEventListener('sync-status-changed', handleSyncChange);
    return () => window.removeEventListener('sync-status-changed', handleSyncChange);
  }, []);

  useEffect(() => {
    if (tableId && products.length > 0) {
      void fetchExistingOrder();
    }
  }, [tableId, products.length]);

  useEffect(() => { void fetchTableAllergie(); }, [tableId]);

  // Conto senza tavolo (sospeso o asporto) riaperto dalla Sala
  useEffect(() => {
    if (!orderId || tableId || products.length === 0 || !supabase) return;
    void supabase.from('ordini').select('*').eq('id', orderId).eq('status', 'IN_ATTESA').maybeSingle()
      .then(({ data }) => { if (data) resumeOrder(data as Order); });
  }, [orderId, tableId, products.length]);

  /** Sync conto tavolo da altri dispositivi (es. telefono cameriere) senza ricaricare. */
  useEffect(() => {
    if (IS_DEMO_MODE || !supabase || !tableName) return;
    const sb = supabase;

    const ordiniCh = sb
      .channel(`pos-realtime-ordini-${tableId ?? tableName}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ordini',
          filter: `nome_cliente=eq.${tableName}`,
        },
        (payload) => {
          if (!localUpdateRef.current) {
            toast.addToast({
              type: 'info',
              title: 'Ordine aggiornato',
              message: payload.eventType === 'INSERT' ? 'Nuovo ordine dal cameriere' : 'Modifiche ricevute dal cameriere',
              duration: 3000,
            });
          }
          localUpdateRef.current = false;
          void fetchExistingOrderRef.current(false);
        }
      )
      .subscribe();

    const channels: ReturnType<typeof sb.channel>[] = [ordiniCh];

    if (tableId) {
      const tavoliCh = sb
        .channel(`pos-realtime-tavoli-${tableId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'tavoli',
            filter: `id=eq.${tableId}`,
          },
          () => {
            if (!localUpdateRef.current) {
              toast.addToast({
                type: 'info',
                title: 'Tavolo aggiornato',
                message: 'Stato tavolo modificato dal cameriere',
                duration: 3000,
              });
            }
            localUpdateRef.current = false;
            void fetchTableAllergie();
            void fetchExistingOrderRef.current(false);
          }
        )
        .subscribe();
      channels.push(tavoliCh);
    }

    return () => {
      channels.forEach((ch) => {
        sb.removeChannel(ch);
      });
    };
  }, [tableId, tableName, toast]);

  const addToCart = (product: Product) => {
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
        newCart[existingIdx] = {
          ...newCart[existingIdx],
          quantity: newCart[existingIdx].quantity + 1
        };
        return newCart;
      }

      const newItem: CustomizedItem = {
        ...product,
        quantity: 1,
        addedIngredients: [],
        removedIngredients: [],
        notes: '',
        portata: currentPortata,
        uniqueId: newUniqueId()
      };
      return [...prev, newItem];
    });
  };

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
    setCart(prev => {
      const existing = prev.find(item => item.uniqueId === uniqueId);
      if (existing && existing.quantity > 1) {
        return prev.map(item => item.uniqueId === uniqueId ? { ...item, quantity: item.quantity - 1 } : item);
      }
      return prev.filter(item => item.uniqueId !== uniqueId);
    });
  };

  const removeEntireItem = (uniqueId: string) => {
    setCart(prev => prev.filter(item => item.uniqueId !== uniqueId));
  };

  const clearCart = () => {
    setCart([]);
    setCurrentPortata('1');
  };

  const addPaninoToCart = (item: CustomizedItem) => {
    setCart(prev => [...prev, { ...item, portata: item.portata ?? currentPortata }]);
  };

  const total = cart.reduce((sum, item) => sum + calculateItemPrice(item, ingredients), 0);
  const discountedTotal = applySconto(total, sconto);
  /** Da incassare adesso: quello che manca, se qualcuno ha già pagato la sua parte */
  const daIncassare = Math.max(0, roundCents(discountedTotal - giaPagato));
  /** Rapporto sconto (totale scontato / pieno): lo sconto del tavolo si applica in proporzione a ogni parte. */
  const discountRatio = total > 0 ? discountedTotal / total : 1;

  /** Cosa non è ancora stato inviato in cucina (etichette NUOVO e pulsante INVIA). */
  const cartPending = computePending(cart, savedQtys, ingredients);
  // Anche uno sconto messo o tolto va salvato, altrimenti si perde riaprendo il tavolo
  const pending = { ...cartPending, dirty: cartPending.dirty || !sameSconto(sconto, savedSconto) };

  return {
    cart, activeOrderId, sconto, giaPagato, tableClienti, tableAllergie, currentPortata, pendingSyncCount,
    total, discountedTotal, daIncassare, discountRatio, pending,
    cartRef, savedItemQtysRef, baseRef, versioneRef, localUpdateRef,
    setCart, setActiveOrderId, setSconto, setSavedQtys, setSavedSconto, setTableClienti, setTableAllergie, setCurrentPortata,
    addToCart, saveCustomization, removeFromCart, removeEntireItem, clearCart, addPaninoToCart,
    hasUnsavedChanges, loadSconto, azzera, resumeOrder, fetchExistingOrder,
  };
}

export type Conto = ReturnType<typeof useConto>;
