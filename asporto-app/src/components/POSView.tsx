import { useEffect, useState, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { requireManagerPin } from '../lib/staffAuth';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import type { Order, Pagamento, Product, Ingredient, OrderCarrelloItem, CustomizedItem, MagazzinoArticolo } from '../types/entities';
import { newUniqueId } from '../lib/id';
import { MOCK_PRODUCTS, MOCK_INGREDIENTS, MOCK_TABLES } from '../lib/MockData';
import { ShoppingCart, Plus, Minus, Trash2, Search, CheckCircle, Calculator, Save, WifiOff, LayoutDashboard, Edit3, X, Users, Receipt, Printer, Sandwich, Pause, UtensilsCrossed, CreditCard, ChefHat, AlertTriangle } from 'lucide-react';
import BillsHistoryModal from './BillsHistoryModal';
import CashPaymentModal from './CashPaymentModal';
import CardPaymentModal from './CardPaymentModal';
import PaymentChoiceModal from './PaymentChoiceModal';
import BillReviewPanel from './BillReviewPanel';
import ProductCustomizationModal from './ProductCustomizationModal';
import PaninoBuilderModal from './PaninoBuilderModal';
import CustomItemModal from './CustomItemModal';
import NumericKeypad from './NumericKeypad';
import { syncManager } from '../lib/OfflineSync';
import { useRearScreen } from '../lib/rearScreen';
import { calculateItemPrice, roundCents } from '../lib/priceUtils';
import { getItemKey, qtyByKey, computePending } from '../lib/orderPending';
import { giaPagato as sommaPagamenti, quotaRomana } from '../lib/conto';
import { baseDa, riallinea, sottrai, type BaseComanda } from '../lib/comanda';
import { applySconto, sameSconto, scontoFromOrder, scontoLabel, scontoToOrder, NESSUNO_SCONTO, type Sconto } from '../lib/sconto';
import { applyItemSplit, splitAmount, subtractSaved, type ItemSelection } from '../lib/splitByItems';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmModal';
import { printKitchenViaAgent, printSalaViaAgent, printReceiptViaAgent, printErrorMessage, comandaNotPrintedToast, isPrintQueued } from '../lib/lanPrint';
import { getPrintAgentUrl, getPrinterIp, getPrinterPort } from '../lib/printConfig';
import {
  addedIngredientsFromStoredOrderLine,
  calculateRemovalsPrice,
  findProductForOrderLine,
} from '../lib/orderCarrelloMap';
import { fetchArticoli } from '../lib/magazzino';

const PORTATA_OPTIONS = [
  { value: '1', label: '1ª Uscita', color: 'text-rose-400 border-rose-500/30 bg-rose-500/10' },
  { value: '2', label: '2ª Uscita', color: 'text-sky-400 border-sky-500/30 bg-sky-500/10' },
  { value: '3', label: '3ª Uscita', color: 'text-amber-400 border-amber-500/30 bg-amber-500/10' },
  { value: '4', label: '4ª Uscita', color: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10' },
  { value: '5', label: '5ª Uscita', color: 'text-fuchsia-400 border-fuchsia-500/30 bg-fuchsia-500/10' },
] as const;

export default function POSView({ tableId: propTableId, tableName: propTableName, onOrderFinished, onNavigateHome }: { tableId?: string, tableName?: string, onOrderFinished?: () => void, onNavigateHome?: () => void }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const tableId = propTableId || searchParams.get('tableId');
  const tableName = propTableName || searchParams.get('tableName');
  /** Aperta dalla Sala per aggiungere piatti: niente riepilogo davanti e, finito, si torna lì */
  const daSala = searchParams.get('da') === 'sala';
  const orderId = searchParams.get('orderId');

  const [products, setProducts] = useState<Product[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [magazzino, setMagazzino] = useState<MagazzinoArticolo[]>([]);
  const [cart, setCart] = useState<CustomizedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [isSplitModalOpen, setIsSplitModalOpen] = useState(false);
  const [splitType, setSplitType] = useState<'NONE' | 'EQUAL' | 'GUESTS' | 'CUSTOM' | 'ITEMS'>('NONE');
  /** Divisione per piatto: pezzi scelti per chi paga adesso */
  const [itemSelection, setItemSelection] = useState<ItemSelection>({});
  /** Pagamento in corso di una parte (per piatto): cosa si paga, cosa resta, quanto */
  const [itemSplitPaying, setItemSplitPaying] = useState<{ paid: CustomizedItem[]; remaining: CustomizedItem[]; amount: number } | null>(null);
  const [customSplitCount, setCustomSplitCount] = useState(2);
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [billsDayOpen, setBillsDayOpen] = useState(false);
  const [billsTableOpen, setBillsTableOpen] = useState(false);
  const [billsSuspendedOpen, setBillsSuspendedOpen] = useState(false);
  const [finishingOrder, setFinishingOrder] = useState(false);
  const [tableClienti, setTableClienti] = useState(0);
  const [splitResult, setSplitResult] = useState<{ parts: number; eachAmount: number } | null>(null);
  const [showBillReview, setShowBillReview] = useState(false);
  const [scontoTipo, setScontotipo] = useState<'percentuale' | 'fisso' | null>(null);
  const [scontoValore, setScontoValore] = useState(0);
  const sconto: Sconto = { tipo: scontoTipo, valore: scontoValore };
  /** Sconto già salvato sull'ordine: se quello a schermo è diverso ci sono modifiche da salvare. */
  const [savedSconto, setSavedScontoState] = useState<Sconto>(NESSUNO_SCONTO);
  /** Quanto è già stato pagato di questo conto (diviso dalla Sala) */
  const [giaPagato, setGiaPagato] = useState(0);
  /** Alla romana in contanti: quante quote mancano. 0 = pagamento unico */
  const [quoteContanti, setQuoteContanti] = useState(0);
  const [incassatoQuote, setIncassatoQuote] = useState(0);
  /** Nota allergie scritta dal cameriere sul tavolo */
  const [tableAllergie, setTableAllergie] = useState('');
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [discountDraftTipo, setDiscountDraftTipo] = useState<'percentuale' | 'fisso'>('percentuale');
  const [discountDraftValue, setDiscountDraftValue] = useState('');
  const [currentPortata, setCurrentPortata] = useState<(typeof PORTATA_OPTIONS)[number]['value']>('1');

  // Pagamento carta (ECR / PAX A35)
  const [paymentChoiceOpen, setPaymentChoiceOpen] = useState(false);
  const [cashPaymentOpen, setCashPaymentOpen] = useState(false);
  const [cashPaymentAmount, setCashPaymentAmount] = useState(0);
  const [cardPaymentOpen, setCardPaymentOpen] = useState(false);
  /** Importo fissato all'apertura: se arrivano altri piatti mentre si paga, la carta non deve cambiare cifra */
  const [cardPaymentTotal, setCardPaymentTotal] = useState(0);
  const [cardPaymentSplitParts, setCardPaymentSplitParts] = useState<number | undefined>(undefined);

  // Customization state
  const [editingItem, setEditingItem] = useState<CustomizedItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [paninoModalOpen, setPaninoModalOpen] = useState(false);
  const [customItemModalOpen, setCustomItemModalOpen] = useState(false);

  // URY-style single/double click
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickCountRef = useRef(0);

  const handleProductClick = (product: Product) => {
    if (!product.disponibile) return;
    clickCountRef.current += 1;
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    clickTimerRef.current = setTimeout(() => {
      if (clickCountRef.current === 1) {
        addToCart(product);
      } else if (clickCountRef.current >= 2) {
        openCustomization(product);
      }
      clickCountRef.current = 0;
    }, 250);
  };

  const toast = useToast();
  const { confirm } = useConfirm();

  /** true se il carrello differisce dall'ultimo salvataggio (stesse chiavi usate per il delta di stampa) */
  function hasUnsavedChanges(): boolean {
    const current = new Map<string, number>();
    for (const item of cartRef.current) {
      const key = getItemKey(item);
      current.set(key, (current.get(key) || 0) + item.quantity);
    }
    const saved = savedItemQtysRef.current;
    if (current.size !== saved.size) return true;
    for (const [key, qty] of current) {
      if (saved.get(key) !== qty) return true;
    }
    return !sameSconto(scontoRef.current, savedScontoRef.current);
  }

  function setSavedSconto(s: Sconto) { savedScontoRef.current = s; setSavedScontoState(s); }

  /** Imposta lo sconto a schermo come già salvato (caricato da un ordine, o azzerato a fine conto). */
  function loadSconto(s: Sconto, pagato = 0) {
    setGiaPagato(pagato);
    setScontotipo(s.tipo);
    setScontoValore(s.valore);
    setSavedSconto(s);
  }

  async function fetchTableAllergie() {
    if (IS_DEMO_MODE || !supabase || !tableId) { setTableAllergie(''); return; }
    const { data } = await supabase.from('tavoli').select('allergie, clienti').eq('id', tableId).maybeSingle();
    if (data) { setTableAllergie(data.allergie || ''); setTableClienti(data.clienti || 0); }
  }

  const tornaInSala = () => navigate(tableId ? `/?tavolo=${tableId}` : orderId ? `/?conto=${orderId}` : '/', { replace: true });

  async function handleBack() {
    if (cart.length > 0 && hasUnsavedChanges()) {
      const ok = await confirm({
        title: 'Modifiche non salvate',
        message: 'Nel carrello ci sono articoli non ancora salvati. Uscire ora li perderà. Continuare?',
        confirmLabel: 'Esci',
        cancelLabel: 'Rimani',
        destructive: true,
      });
      if (!ok) return;
    }
    if (daSala) {
      tornaInSala();
    } else if (onNavigateHome) {
      onNavigateHome();
    } else if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  }
  const productsRef = useRef(products);
  const ingredientsRef = useRef(ingredients);
  const localUpdateRef = useRef(false);
  const savedItemQtysRef = useRef<Map<string, number>>(new Map());
  /** Quantità già inviate in cucina, anche come stato: servono per "NUOVO" e per il pulsante INVIA. */
  const [savedQtys, setSavedQtysState] = useState<Map<string, number>>(new Map());
  const setSavedQtys = (m: Map<string, number>) => { savedItemQtysRef.current = m; setSavedQtysState(m); };
  const cartRef = useRef<CustomizedItem[]>(cart);
  const scontoRef = useRef<Sconto>(sconto);
  const savedScontoRef = useRef<Sconto>(NESSUNO_SCONTO);
  /** Il conto come l'ha il server (o come l'abbiamo appena salvato): i salvataggi mandano la differenza da qui */
  const baseRef = useRef<BaseComanda | null>(null);
  /** Cresce a ogni salvataggio: una lettura partita prima ha dati vecchi e non va applicata */
  const versioneRef = useRef(0);
  /** Un aggiornamento è arrivato mentre c'erano comande in coda: si rilegge appena sono partite */
  const daRileggereRef = useRef(false);
  scontoRef.current = sconto;
  productsRef.current = products;
  ingredientsRef.current = ingredients;
  cartRef.current = cart;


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

  async function fetchProducts() {
    if (IS_DEMO_MODE) {
      setProducts(MOCK_PRODUCTS);
      setLoading(false);
      return;
    }
    try {
      if (!supabase) {
        setProducts(MOCK_PRODUCTS);
        return;
      }
      const { data } = await supabase
        .from('prodotti')
        .select('*')
        .order('categoria', { ascending: true })
        .order('nome', { ascending: true });
      if (data) setProducts(data);
    } finally {
      setLoading(false);
    }
  }

  async function fetchIngredients() {
    if (IS_DEMO_MODE || !supabase) {
      setIngredients(MOCK_INGREDIENTS);
      return;
    }
    const { data } = await supabase.from('ingredienti').select('*');
    if (data) setIngredients(data);
  }

  async function fetchMagazzino() {
    if (IS_DEMO_MODE || !supabase) return;
    setMagazzino(await fetchArticoli());
  }

  async function fetchExistingOrder(force = true) {
    if (IS_DEMO_MODE) {
      const mockTable = MOCK_TABLES.find(t => t.id === tableId || t.nome === tableName);
      if (mockTable) {
        setTableClienti(mockTable.clienti || 0);
        if (mockTable.clienti > 0) {
          const copertoProd = MOCK_PRODUCTS.find(p => p.nome === 'COPERTO');
          if (copertoProd) {
            setCart([{
              ...copertoProd,
              quantity: mockTable.clienti,
              addedIngredients: [],
              removedIngredients: [],
              notes: '',
              uniqueId: 'initial-coperto'
            }]);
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
      const prods = productsRef.current;
      const ings = ingredientsRef.current;
      const mappedCart = (order.carrello || []).map((item: OrderCarrelloItem) => {
        const product = findProductForOrderLine(prods, item.nome);
        const basePrezzo = product?.prezzo ?? item.prezzo_unitario ?? 0;
        const rimozioni = item.modifiche?.rimozioni || [];
        const removalsPrice = calculateRemovalsPrice(rimozioni, ings);
        return {
          ...(product || { id: newUniqueId(), nome: item.nome, prezzo: basePrezzo, categoria: 'Generale', disponibile: true, ingredienti: [] }),
          quantity: item.quantity,
          addedIngredients: addedIngredientsFromStoredOrderLine(item, ings, basePrezzo, removalsPrice),
          removedIngredients: rimozioni,
          notes: item.modifiche?.note || '',
          portata: item.portata,
          uniqueId: newUniqueId()
        };
      });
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
      if (mappedCart.length > 0 && !daSala) setShowBillReview(true);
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
            const initialCart = [{
              ...copertoProd,
              quantity: table.clienti,
              addedIngredients: [],
              removedIngredients: [],
              notes: '',
              uniqueId: 'initial-coperto'
            }];
            setCart(initialCart);
            setSavedQtys(qtyByKey(initialCart));
          }
        }
      }
      setCurrentPortata('1');
    }
  }

  const fetchExistingOrderRef = useRef(fetchExistingOrder);
  fetchExistingOrderRef.current = fetchExistingOrder;

  useEffect(() => {
    void fetchProducts();
    void fetchIngredients();
    void fetchMagazzino();

    if (!supabase) return;
    const sb = supabase;

    const productsChannel = sb
      .channel('public:prodotti-pos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'prodotti' }, () => void fetchProducts())
      .subscribe();
    const ingredientsChannel = sb
      .channel('public:ingredienti')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ingredienti' }, () => void fetchIngredients())
      .subscribe();
    const magazzinoChannel = sb
      .channel('public:magazzino-pos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'magazzino_articoli' }, () => void fetchMagazzino())
      .subscribe();
    return () => { 
      sb.removeChannel(productsChannel); 
      sb.removeChannel(ingredientsChannel);
      sb.removeChannel(magazzinoChannel);
    };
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

  useEffect(() => {
    if (searchParams.get('showHold') === 'true') setBillsSuspendedOpen(true);
    if (searchParams.get('showBills') === 'day') setBillsDayOpen(true);
  }, [searchParams]);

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

  const openCustomization = (product: Product) => {
    setEditingItem({
      ...product,
      quantity: 1,
      addedIngredients: [],
      removedIngredients: [],
      notes: '',
      portata: currentPortata,
      uniqueId: newUniqueId()
    });
    setIsModalOpen(true);
  };

  const editCartItem = (item: CustomizedItem) => {
    setEditingItem({ ...item });
    setIsModalOpen(true);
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
    setIsModalOpen(false);
    setEditingItem(null);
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

  /** Cosa non è ancora stato inviato in cucina (etichette NUOVO e pulsante INVIA). */
  const cartPending = computePending(cart, savedQtys, ingredients);
  // Anche uno sconto messo o tolto va salvato, altrimenti si perde riaprendo il tavolo
  const pending = { ...cartPending, dirty: cartPending.dirty || !sameSconto(sconto, savedSconto) };

  /** Ristampa di cucina, sala o tutto: chiede conferma (doppioni in cucina) e segnala gli errori. */
  const reprint = async (kind: 'tutto' | 'cucina' | 'sala') => {
    if (cart.length === 0 || printBusy) return;
    const ok = await confirm({
      title: kind === 'tutto' ? 'Ristampare tutta la comanda?' : `Ristampare la comanda ${kind}?`,
      message: 'Viene stampato di nuovo TUTTO, non solo le aggiunte. Per mandare solo i piatti nuovi usa INVIA.',
      confirmLabel: 'Ristampa',
      cancelLabel: 'Annulla',
    });
    if (!ok) return;
    if (kind === 'tutto') { await handlePrintFull(); return; }
    const salaCats = ['Bevande', 'Dolce', 'Dolci', 'Caffè e Liquori'];
    const items = cart.filter(i => i.categoria !== 'Servizio').filter(i => (kind === 'sala') === salaCats.includes(i.categoria));
    if (items.length === 0) return;
    setPrintBusy('comanda');
    try {
      const orderTime = new Date().toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      if (kind === 'cucina') await printKitchenViaAgent(items, tableName || 'Tavolo', getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), orderTime, tableAllergie || undefined);
      else await printSalaViaAgent(items, tableName || 'Tavolo', getPrintAgentUrl(), getPrinterIp(), getPrinterPort());
      toast.addToast({ type: 'success', title: 'Ristampata', message: `Comanda ${kind} inviata alla stampante.`, duration: 2500 });
    } catch (error) {
      toast.addToast({
        type: isPrintQueued(error) ? 'warning' : 'error',
        title: isPrintQueued(error) ? 'Comanda in attesa di stampa' : 'Stampa non riuscita',
        message: printErrorMessage(error),
        duration: isPrintQueued(error) ? 10000 : 4500,
      });
    } finally {
      setPrintBusy(null);
    }
  };

  const rearScreen = useRearScreen({
    table: tableName || 'Banco',
    cart,
    total: discountedTotal,
    status: cardPaymentOpen ? 'paying' : null,
  });


  /** `incassato` = soldi presi davvero: se il conto è cresciuto mentre si pagava, il server lo lascia aperto. */
  const handleFinishOrder = async (incassato: { importo: number; metodo: Pagamento['metodo'] }) => {
    if (cart.length === 0 || finishingOrder) return;

    localUpdateRef.current = true;
    setFinishingOrder(true);
    try {
      const orderData = {
        nome_cliente: tableName || 'POS VENDITA',
        orario_ritiro: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
        totale: discountedTotal,
        status: 'COMPLETATO' as const,
        carrello: cart.map(i => {
          const extras = i.addedIngredients.reduce((s, a) => s + a.prezzo, 0);
          const removals = i.removedIngredients.reduce((s, rName) => {
            const ing = ingredients.find(ig => ig.nome.toLowerCase() === rName.toLowerCase());
            return s + (ing?.prezzo_rimozione || 0);
          }, 0);
          return {
            nome: i.nome,
            quantity: i.quantity,
            prezzo_unitario: Math.max(0, i.prezzo + extras - removals),
            portata: i.portata,
            modifiche: {
              aggiunte: i.addedIngredients.map(a => a.nome),
              rimozioni: i.removedIngredients,
              note: i.notes
            }
          };
        }),
        ...scontoToOrder(sconto),
      };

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
          if (data) resumeOrder(data as Order); else await fetchExistingOrder();
          return;
        }
      } else {
        await syncManager.pushOrder(orderData);
      }
      void fetchMagazzino();

      if (tableId) {
        await syncManager.pushTableUpdate(tableId, { status: 'LIBERO', clienti: 0 }, activeOrderId ?? undefined);
      }

      baseRef.current = null;
      versioneRef.current++;
      setActiveOrderId(null);
      setSavedQtys(new Map());
      rearScreen.pulse('paid', discountedTotal);
      // Senza, al banco lo sconto restava attivo anche per il cliente dopo
      loadSconto(NESSUNO_SCONTO);
      setTableAllergie('');
      setOrderSuccess(true);
      setCart([]);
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

  /** Stampa in corso: blocca i pulsanti di stampa così più tocchi non mandano più copie. */
  const [printBusy, setPrintBusy] = useState<null | 'comanda' | 'ricevuta'>(null);

  const handlePrintReceipt = async () => {
    if (cart.length === 0 || printBusy) return;
    setPrintBusy('ricevuta');
    try {
      await printReceiptViaAgent(cart, tableName || 'POS', discountedTotal, getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), {
        lineTotals: cart.map(i => calculateItemPrice(i, ingredients)),
        subtotal: total,
        discount: Math.max(0, total - discountedTotal),
        discountLabel: scontoLabel(sconto),
      });
      toast.addToast({ type: 'success', title: 'Ricevuta stampata', message: 'Inviata alla stampante.', duration: 2500 });
    } catch (error) {
      toast.addToast({ type: 'error', title: 'Stampa non riuscita', message: printErrorMessage(error), duration: 4500 });
    } finally {
      setPrintBusy(null);
    }
  };

  const handlePrintFull = async () => {
    if (cart.length === 0 || printBusy) return;
    setPrintBusy('comanda');
    const salaCats = ['Bevande', 'Dolce', 'Dolci', 'Caffè e Liquori'];
    const tableLabel = tableName || 'Tavolo';

    // STAMPA = ristampa SEMPRE tutto il carrello (escluso Servizio/Coperto)
    const itemsToPrint = cart.filter(i => i.categoria !== 'Servizio');
    const cucinaItems = itemsToPrint.filter(i => !salaCats.includes(i.categoria));
    const salaItems = itemsToPrint.filter(i => salaCats.includes(i.categoria));
    try {
      const orderTime = new Date().toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      // Cucina e sala sempre tutte e due: se la prima non esce la seconda va provata lo stesso
      const failed: string[] = [];
      let reason: unknown;
      if (cucinaItems.length > 0) {
        await printKitchenViaAgent(cucinaItems, tableLabel, getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), orderTime, tableAllergie || undefined)
          .catch((e: unknown) => { failed.push('cucina'); reason = e; });
      }
      if (salaItems.length > 0) {
        await printSalaViaAgent(salaItems, tableLabel, getPrintAgentUrl(), getPrinterIp(), getPrinterPort())
          .catch((e: unknown) => { failed.push('sala'); reason = e; });
      }
      if (failed.length > 0) throw reason;
      toast.addToast({
        type: 'success',
        title: 'Comanda stampata',
        message: 'Cucina e sala inviate alla stampante LAN.',
        duration: 2500,
      });
    } catch (error) {
      console.error('Print failed:', error);
      toast.addToast({
        type: isPrintQueued(error) ? 'warning' : 'error',
        title: isPrintQueued(error) ? 'Comanda in attesa di stampa' : 'Stampa non riuscita',
        message: printErrorMessage(error),
        duration: isPrintQueued(error) ? 10000 : 4500,
      });
    } finally {
      setPrintBusy(null);
    }
  };

  const handleUpdateBill = async () => {
    if (cart.length === 0 || !tableId) return;
    
    const isUpdate = !!activeOrderId;
    const printDeltaQty = localStorage.getItem('risto_print_delta_qty') === 'true';

    // Calculate delta items to print (only new items since last save)
    let printItems: CustomizedItem[] = [];
    if (isUpdate) {
      for (const item of cart) {
        if (item.categoria === 'Servizio') continue;
        const key = getItemKey(item);
        const oldQty = savedItemQtysRef.current.get(key) || 0;
        if (item.quantity > oldQty) {
          const deltaQty = item.quantity - oldQty;
          printItems.push({ ...item, quantity: printDeltaQty && oldQty > 0 ? deltaQty : item.quantity });
        }
      }
    } else {
      // First time: all items are new
      printItems = cart.filter(i => i.categoria !== 'Servizio');
    }

    localUpdateRef.current = true;
    try {
      const orderData = {
        nome_cliente: tableName || 'POS',
        orario_ritiro: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
        totale: discountedTotal,
        status: 'IN_ATTESA' as const,
        carrello: cart.map(i => {
          const extras = i.addedIngredients.reduce((s, a) => s + a.prezzo, 0);
          const removals = i.removedIngredients.reduce((s, rName) => {
            const ing = ingredients.find(ig => ig.nome.toLowerCase() === rName.toLowerCase());
            return s + (ing?.prezzo_rimozione || 0);
          }, 0);
          return {
            nome: i.nome,
            quantity: i.quantity,
            prezzo_unitario: Math.max(0, i.prezzo + extras - removals),
            portata: i.portata,
            modifiche: {
              aggiunte: i.addedIngredients.map(a => a.nome),
              rimozioni: i.removedIngredients,
              note: i.notes
            }
          };
        }),
        ...scontoToOrder(sconto),
      };

      const salvato = () => {
        baseRef.current = baseDa(orderData);
        versioneRef.current++;
        setSavedQtys(qtyByKey(cart));
        setSavedSconto(sconto);
      };
      versioneRef.current++;
      if (isUpdate) {
        setActiveOrderId(await syncManager.pushOrder({ ...orderData, id: activeOrderId }, { base: baseRef.current }));
        salvato();
      } else {
        // L'ordine appena creato diventa quello attivo: i salvataggi successivi lo aggiornano
        // invece di crearne un altro (e stampano solo le aggiunte).
        setActiveOrderId(await syncManager.pushOrder(orderData));
        salvato();
        await syncManager.pushTableUpdate(tableId, { status: 'OCCUPATO' });
      }
      void fetchMagazzino();

      // Print delta items if any
      if (printItems.length > 0) {
        const orderTime = new Date().toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        const salaCats = ['Bevande', 'Dolce', 'Dolci', 'Caffè e Liquori'];
        const cucinaItems = printItems.filter(i => !salaCats.includes(i.categoria));
        const salaItems = printItems.filter(i => salaCats.includes(i.categoria));
        const label = isUpdate ? `${tableName || 'Tavolo'} (AGGIUNTA)` : tableName || 'Tavolo';
        // La cucina lavora solo sui fogli: se la comanda non esce bisogna saperlo subito.
        const failed: string[] = [];
        let reason: unknown;
        if (cucinaItems.length > 0) {
          await printKitchenViaAgent(cucinaItems, label, getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), orderTime, tableAllergie || undefined)
            .catch((e: unknown) => { failed.push('cucina'); reason = e; });
        }
        if (salaItems.length > 0) {
          await printSalaViaAgent(salaItems, label, getPrintAgentUrl(), getPrinterIp(), getPrinterPort())
            .catch((e: unknown) => { failed.push('sala'); reason = e; });
        }
        if (failed.length > 0) toast.addToast(comandaNotPrintedToast(failed, reason, 'Conto salvato'));
      }
      
      if (daSala) { tornaInSala(); return; }
      setOrderSuccess(true);
    } catch (error) {
      console.error('Error updating bill:', error);
      toast.addToast({ type: 'error', title: 'Errore', message: 'Errore durante l\'aggiornamento del conto.' });
    }
  };

  const handleFreeTable = async () => {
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
      baseRef.current = null;
      versioneRef.current++;
      setActiveOrderId(null);
      setSavedQtys(new Map());
      setCart([]);
      loadSconto(NESSUNO_SCONTO);
      setTableAllergie('');
      setShowBillReview(false);
      setSplitType('NONE');
      setSplitResult(null);
      setTableClienti(0);
      setOrderSuccess(true);
      setTimeout(() => setOrderSuccess(false), 1500);
    } catch (error) {
      console.error('Error freeing table:', error);
      toast.addToast({ type: 'error', title: 'Errore', message: 'Errore durante la liberazione del tavolo.' });
    }
  };

  const openDiscountModal = () => {
    setDiscountDraftTipo(scontoTipo || 'percentuale');
    setDiscountDraftValue(scontoValore > 0 ? String(scontoValore) : '');
    setDiscountModalOpen(true);
  };

  const applyDiscount = () => {
    const value = parseFloat(discountDraftValue);
    if (isNaN(value) || value <= 0) return;
    setScontotipo(discountDraftTipo);
    setScontoValore(discountDraftTipo === 'percentuale' ? Math.min(100, value) : value);
    setDiscountModalOpen(false);
  };

  const removeDiscount = () => {
    setScontotipo(null);
    setScontoValore(0);
    setDiscountModalOpen(false);
  };

  const resumeOrder = (order: Order) => {
    setActiveOrderId(order.id);
    baseRef.current = baseDa(order);
    const prods = productsRef.current;
    const ings = ingredientsRef.current;
    const mappedCart = (order.carrello || []).map((item: OrderCarrelloItem) => {
      const product = findProductForOrderLine(prods, item.nome);
      const basePrezzo = product?.prezzo ?? item.prezzo_unitario ?? 0;
      const rimozioni = item.modifiche?.rimozioni || [];
      const removalsPrice = calculateRemovalsPrice(rimozioni, ings);
      return {
        ...(product || { id: newUniqueId(), nome: item.nome, prezzo: basePrezzo, categoria: 'Generale', disponibile: true, ingredienti: [] }),
        quantity: item.quantity,
        addedIngredients: addedIngredientsFromStoredOrderLine(item, ings, basePrezzo, removalsPrice),
        removedIngredients: rimozioni,
        notes: item.modifiche?.note || '',
        portata: item.portata,
        uniqueId: newUniqueId()
      };
    });
    setCart(mappedCart);
    setSavedQtys(qtyByKey(mappedCart));
    loadSconto(scontoFromOrder(order), sommaPagamenti(order));
    setBillsTableOpen(false);
    setBillsDayOpen(false);
    setBillsSuspendedOpen(false);
    toast.addToast({
      type: 'success',
      title: 'Conto caricato',
      message: `Caricato l'ordine di "${order.nome_cliente}"`,
      duration: 3000,
    });
  };

  const handleHoldBill = async () => {
    if (cart.length === 0 || finishingOrder) return;
    
    let name = tableName;
    if (!name) {
      const enteredName = prompt("Inserisci un riferimento per il conto in sospeso (es. Asporto 1, Mario...):");
      if (enteredName === null) return; // Annullato dall'utente
      name = enteredName.trim() || `Asporto #${new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
    }

    localUpdateRef.current = true;
    setFinishingOrder(true);
    try {
      const orderData = {
        nome_cliente: name,
        orario_ritiro: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
        totale: discountedTotal,
        status: 'IN_ATTESA' as const,
        carrello: cart.map(i => {
          const extras = i.addedIngredients.reduce((s, a) => s + a.prezzo, 0);
          const removals = i.removedIngredients.reduce((s, rName) => {
            const ing = ingredients.find(ig => ig.nome.toLowerCase() === rName.toLowerCase());
            return s + (ing?.prezzo_rimozione || 0);
          }, 0);
          return {
            nome: i.nome,
            quantity: i.quantity,
            prezzo_unitario: Math.max(0, i.prezzo + extras - removals),
            portata: i.portata,
            modifiche: {
              aggiunte: i.addedIngredients.map(a => a.nome),
              rimozioni: i.removedIngredients,
              note: i.notes
            }
          };
        }),
        ...scontoToOrder(sconto),
      };

      if (activeOrderId) {
        await syncManager.pushOrder({ ...orderData, id: activeOrderId }, { base: baseRef.current });
      } else {
        await syncManager.pushOrder(orderData);
      }

      if (tableId) {
        await syncManager.pushTableUpdate(tableId, { status: 'OCCUPATO' });
      }

      baseRef.current = null;
      versioneRef.current++;
      setActiveOrderId(null);
      setSavedQtys(new Map());
      setCart([]);
      loadSconto(NESSUNO_SCONTO);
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


  const openCardPayment = (splitParts?: number) => {
    setCardPaymentSplitParts(splitParts);
    setCardPaymentTotal(daIncassare);
    setCardPaymentOpen(true);
  };

  /** Rapporto sconto (totale scontato / pieno): lo sconto del tavolo si applica in proporzione a ogni parte. */
  const discountRatio = total > 0 ? discountedTotal / total : 1;

  const cartToCarrello = (items: CustomizedItem[]) => items.map(i => {
    const extras = i.addedIngredients.reduce((s, a) => s + a.prezzo, 0);
    const removals = i.removedIngredients.reduce((s, rName) => {
      const ing = ingredients.find(ig => ig.nome.toLowerCase() === rName.toLowerCase());
      return s + (ing?.prezzo_rimozione || 0);
    }, 0);
    return {
      nome: i.nome,
      quantity: i.quantity,
      prezzo_unitario: Math.max(0, i.prezzo + extras - removals),
      portata: i.portata,
      modifiche: { aggiunte: i.addedIngredients.map(a => a.nome), rimozioni: i.removedIngredients, note: i.notes },
    };
  });

  /** Avvia il pagamento dei piatti scelti. Se sono tutti, è un normale "chiudi conto". */
  const startItemPayment = (method: 'cash' | 'card') => {
    const { paid, remaining } = applyItemSplit(cart, itemSelection);
    if (paid.length === 0) return;
    setIsSplitModalOpen(false);
    if (remaining.length === 0) {
      setItemSplitPaying(null);
      if (method === 'cash') { setQuoteContanti(0); setCashPaymentAmount(discountedTotal); setCashPaymentOpen(true); }
      else openCardPayment();
      return;
    }
    const amount = splitAmount(paid, ingredients, discountRatio);
    setItemSplitPaying({ paid, remaining, amount });
    if (method === 'cash') { setQuoteContanti(0); setCashPaymentAmount(amount); setCashPaymentOpen(true); }
    else { setCardPaymentSplitParts(undefined); setCardPaymentOpen(true); }
  };

  /**
   * Pagamento di una parte riuscito: i piatti pagati diventano un ordine COMPLETATO (conta negli
   * incassi e nei report), il resto rimane aperto sul tavolo.
   */
  const finishItemSplit = async () => {
    const pay = itemSplitPaying;
    if (!pay) return;
    setFinishingOrder(true);
    localUpdateRef.current = true;
    try {
      const orario = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
      // Il carrello di adesso meno i pagati: mentre si pagava possono essere arrivati altri piatti
      const restano = sottrai(cartRef.current, qtyByKey(pay.paid));
      versioneRef.current++;
      await syncManager.pushOrder({
        nome_cliente: tableName || 'POS VENDITA',
        orario_ritiro: orario,
        totale: pay.amount,
        status: 'COMPLETATO' as const,
        carrello: cartToCarrello(pay.paid),
      });
      const restTotale = splitAmount(restano, ingredients, discountRatio);
      // Uno sconto in euro è già stato usato in parte: su ciò che resta vale solo la quota rimanente
      const restSconto: Sconto = scontoTipo === 'fisso'
        ? { tipo: 'fisso', valore: roundCents(splitAmount(restano, ingredients) - restTotale) }
        : sconto;
      if (activeOrderId) {
        const resto = { carrello: cartToCarrello(restano), totale: restTotale, ...scontoToOrder(restSconto) };
        await syncManager.pushOrder({ id: activeOrderId, ...resto }, { base: baseRef.current });
        baseRef.current = baseDa({ nome_cliente: baseRef.current?.nome_cliente, ...resto });
      } else {
        const resto = {
          nome_cliente: tableName || 'POS VENDITA', orario_ritiro: orario, totale: restTotale,
          status: 'IN_ATTESA' as const, carrello: cartToCarrello(restano), ...scontoToOrder(restSconto),
        };
        setActiveOrderId(await syncManager.pushOrder(resto));
        baseRef.current = baseDa(resto);
      }
      versioneRef.current++;
      setCart(restano);
      loadSconto(restSconto);
      setSavedQtys(subtractSaved(savedItemQtysRef.current, pay.paid));
      setItemSelection({});
      setItemSplitPaying(null);
      void fetchMagazzino();
      toast.addToast({ type: 'success', title: `Pagato €${pay.amount.toFixed(2)}`, message: `Restano €${restTotale.toFixed(2)} sul tavolo.`, duration: 3500 });
    } catch (error) {
      console.error('Errore pagamento parziale:', error);
      toast.addToast({ type: 'error', title: 'Errore', message: 'Pagamento parziale non registrato. Riprova.' });
    } finally {
      setFinishingOrder(false);
    }
  };

  const handleCardAllPaid = () => {
    setCardPaymentOpen(false);
    setCardPaymentSplitParts(undefined);
    setSplitResult(null);
    setIsSplitModalOpen(false);
    if (itemSplitPaying) { void finishItemSplit(); return; }
    void handleFinishOrder({ importo: cardPaymentTotal, metodo: 'carta' });
  };

  const categoryDefs: { label: string; match: string[] }[] = [
    { label: 'Antipasto', match: ['Antipasto', 'Antipasti'] },
    { label: 'Primo', match: ['Primo', 'Primi'] },
    { label: 'Secondo', match: ['Secondo', 'Secondi'] },
    { label: 'Contorni', match: ['Contorni'] },
    { label: 'Fritti', match: ['Fritti'] },
    { label: 'Pizze', match: ['Pizze Rosse', 'Pizze Bianche', 'Pizze Speciali'] },
    { label: 'Bevande', match: ['Bevande'] },
    { label: 'Dolce', match: ['Dolce', 'Dolci'] },
    { label: 'Caffè e Liquori', match: ['Caffè e Liquori'] },
    { label: 'Servizio', match: ['Servizio'] },
  ];
  const activeDef = categoryDefs.find(d => d.label === activeCategory);
  const filteredProducts = products.filter(p => {
    if (activeCategory) {
      const match = activeDef ? activeDef.match : [activeCategory];
      if (!match.includes(p.categoria)) return false;
    }
    if (searchQuery && !p.nome.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    const missingIngredients = p.ingredienti?.filter(ingName => {
      const ingredient = ingredients.find(i => i.nome === ingName);
      return ingredient && !ingredient.disponibile;
    }) || [];
    return p.disponibile && missingIngredients.length === 0;
  });

  if (loading) return <div className="flex-1 flex justify-center items-center bg-charcoal"><div className="w-12 h-12 border-4 border-gold border-t-transparent rounded-full animate-spin"></div></div>;

  return (
    <>
      {/* Riepilogo conto */}
      {showBillReview && (
        <BillReviewPanel
          cart={cart}
          ingredients={ingredients}
          tableName={tableName}
          covers={tableClienti}
          allergie={tableAllergie}
          total={total}
          discountedTotal={discountedTotal}
          scontoTipo={scontoTipo}
          scontoValore={scontoValore}
          pending={pending}
          isTable={!!tableId}
          busy={finishingOrder}
          printBusy={!!printBusy}
          portate={PORTATA_OPTIONS}
          onClose={() => setShowBillReview(false)}
          onDiscount={openDiscountModal}
          onPrintReceipt={() => void handlePrintReceipt()}
          onSend={() => void handleUpdateBill()}
          giaPagato={giaPagato}
          onSplit={() => {
            // Le quote già pagate sono scritte sull'ordine e le conosce la Sala: qui si incassa solo il saldo
            if (giaPagato > 0) { toast.addToast({ type: 'info', title: 'Conto già diviso', message: 'Continua la divisione dalla Sala, toccando il tavolo.', duration: 4000 }); return; }
            setIsSplitModalOpen(true);
          }}
          onHold={() => void handleHoldBill()}
          onFreeTable={() => void handleFreeTable()}
          onCheckout={() => setPaymentChoiceOpen(true)}
        />
      )}

      <div className="h-dvh flex bg-charcoal text-white overflow-hidden">

      {/* Lato sinistro: Categorie Menu (stile URY) */}
      <aside className="w-[88px] shrink-0 bg-surface/80 border-r border-surface-light flex flex-col items-center py-4 gap-1 overflow-y-auto">
        <div className="text-[12px] font-bold text-gray-400 mb-1 pb-2 border-b border-surface-light w-full text-center">Categorie</div>
        <button
          onClick={() => setActiveCategory(null)}
          className={`w-[76px] h-[52px] rounded-2xl border flex items-center justify-center transition-all active:scale-90 text-[12px] font-black uppercase tracking-wider ${
            activeCategory === null
              ? 'bg-gold border-gold text-black shadow-lg shadow-gold/20'
              : 'bg-charcoal border-surface-light text-gray-500 hover:text-white hover:border-gray-500'
          }`}
        >
          Tutti
        </button>
        {(() => {
          const coveredCats = new Set(categoryDefs.flatMap(d => d.match));
          const extraCats = Array.from(new Set(products.map(p => p.categoria)))
            .filter(c => !coveredCats.has(c) && c !== 'EXTRA')
            .sort();
          return [...categoryDefs, ...extraCats.map(c => ({ label: c, match: [c] }))].filter(def => def.match.some(c => products.some(p => p.categoria === c)));
        })().map(def => {
          const isActive = activeCategory === def.label;
          const icons: Record<string, string> = {
            Antipasto: '🥗', Primo: '🍝', Secondo: '🥩', Contorni: '🥦',
            Fritti: '🍟', Pizze: '🍕', Bevande: '🥤', Dolce: '🍰',
            'Caffè e Liquori': '☕', Servizio: '⚙️'
          };
          return (
            <button
              key={def.label}
              type="button"
              onClick={() => setActiveCategory(isActive ? null : def.label)}
              className={`w-[76px] min-h-[56px] py-1 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-all active:scale-90 ${
                isActive
                  ? 'bg-gold border-gold text-black shadow-lg shadow-gold/20'
                  : 'bg-charcoal border-surface-light text-gray-300 hover:text-white hover:border-gray-500'
              }`}
            >
              <span className="text-base leading-none">{icons[def.label] || '📋'}</span>
              <span className="text-[12px] font-bold leading-tight text-center px-0.5">{def.label}</span>
            </button>
          );
        })}
        <div className="mt-auto pt-2 border-t border-surface-light w-full flex flex-col items-center gap-1">
          <button
            onClick={() => setPaninoModalOpen(true)}
            className="w-[76px] h-11 rounded-2xl border border-gold/30 bg-gold/10 text-gold text-[12px] font-bold transition-all hover:bg-gold/20 active:scale-90 flex items-center justify-center gap-1"
          >
            <Sandwich size={14} /> Panino
          </button>
          <button
            onClick={() => setCustomItemModalOpen(true)}
            className="w-[76px] h-11 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 text-emerald-400 text-[12px] font-bold transition-all hover:bg-emerald-500/20 active:scale-90 flex items-center justify-center gap-1"
          >
            <UtensilsCrossed size={14} /> Extra
          </button>
        </div>
      </aside>

      {/* Colonna centrale: Menu Prodotti */}
      <div className="flex-1 flex flex-col min-w-0 p-4 lg:p-6 min-h-0">
        <header className="mb-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <button
              onClick={() => void handleBack()}
              aria-label="Torna indietro"
              className="w-12 h-12 shrink-0 flex items-center justify-center bg-surface border border-surface-light rounded-2xl text-gray-400 hover:text-white active:scale-95"
            >
              <LayoutDashboard className="w-6 h-6" />
            </button>
            {/* Quale conto si sta battendo: deve leggersi sempre, anche col riepilogo chiuso */}
            <div className="min-w-0 mr-auto">
              <h1 className="text-3xl font-black text-white tracking-tight leading-none truncate">{tableName || 'Banco'}</h1>
              <p className="mt-1 text-sm font-bold text-gray-400">
                {tableId ? (tableClienti > 0 ? `${tableClienti} coperti` : 'Tavolo') : tableName ? 'Conto con nome' : 'Vendita senza tavolo'}
                {pendingSyncCount > 0 && (
                  <span className="ml-2 inline-flex items-center gap-1 text-sky-300"><WifiOff size={12} /> {pendingSyncCount} da sincronizzare</span>
                )}
              </p>
            </div>
            <div className="flex gap-2">
              {tableName && (
                <button type="button" onClick={() => setBillsTableOpen(true)} className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl bg-charcoal border border-surface-light text-[13px] font-bold text-gray-300 active:scale-95">
                  <Receipt size={15} /> Storico
                </button>
              )}
              <button type="button" onClick={() => setBillsDayOpen(true)} className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl bg-charcoal border border-surface-light text-[13px] font-bold text-gray-300 active:scale-95">
                <Receipt size={15} /> Oggi
              </button>
              <button type="button" onClick={() => setBillsSuspendedOpen(true)} className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl bg-charcoal border border-surface-light text-[13px] font-bold text-amber-400 active:scale-95">
                <Pause size={15} /> Sospesi
              </button>
            </div>
          </div>

          {/* Search Bar */}
          <div className="relative w-full max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
            <input
              type="text"
              placeholder="Cerca prodotto..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-surface border border-surface-light rounded-2xl py-3 pl-12 pr-12 text-white font-bold outline-none focus:border-gold transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white transition-colors"
              >
                <X size={18} />
              </button>
            )}
          </div>

          {/* Uscita: un tocco per scegliere dove vanno i piatti che aggiungi */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-gray-400">Uscita</span>
            <div className="flex gap-1.5">
              {PORTATA_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setCurrentPortata(opt.value)}
                  aria-pressed={currentPortata === opt.value}
                  className={`min-w-[52px] h-11 px-3 rounded-xl border font-black text-sm transition-all active:scale-95 ${
                    currentPortata === opt.value ? `${opt.color} border-current ring-2 ring-current/40` : 'bg-charcoal border-surface-light text-gray-400'
                  }`}
                >
                  {opt.label.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

        </header>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar pb-12">
          {(() => {
            const showSub = activeCategory === 'Bevande' || (!activeCategory && filteredProducts.some(p => p.categoria === 'Bevande'));
            const gridClass = 'grid grid-cols-2 min-[1100px]:landscape:grid-cols-3 min-[1360px]:landscape:grid-cols-4 gap-3';
            // Va dichiarata PRIMA dei return: renderProductCard (sotto) la usa, e il codice dopo un return
            // non viene mai eseguito (il minificatore lo elimina → "P is not defined" all'apertura del tavolo)
            const stockByProdotto = new Map<string, MagazzinoArticolo>(
              magazzino
                .filter((a): a is MagazzinoArticolo & { prodotto_id: string } => !!a.prodotto_id)
                .map(a => [a.prodotto_id, a]),
            );

            if (showSub) {
              const bevande = filteredProducts.filter(p => p.categoria === 'Bevande');
              const other = filteredProducts.filter(p => p.categoria !== 'Bevande');
              const subcats = [...new Set(bevande.map(p => p.sottocategoria || 'Altro'))];
              return (
                <>
                  {other.length > 0 && (
                    <div className={gridClass}>
                      {other.map(p => renderProductCard(p))}
                    </div>
                  )}
                  {subcats.map(sub => (
                    <div key={sub}>
                      <div className="text-[12px] font-black text-gold uppercase tracking-widest py-3 mb-2 border-b border-surface-light">{sub}</div>
                      <div className={gridClass}>
                        {bevande.filter(p => (p.sottocategoria || 'Altro') === sub).map(p => renderProductCard(p))}
                      </div>
                    </div>
                  ))}
                </>
              );
            }

            return <div className={gridClass}>{filteredProducts.map(p => renderProductCard(p))}</div>;

            function renderProductCard(product: Product) {
              const missingIngredients = product.ingredienti?.filter(ingName => {
                const ingredient = ingredients.find(i => i.nome === ingName);
                return ingredient && !ingredient.disponibile;
              }) || [];
              const isTrulyAvailable = product.disponibile && missingIngredients.length === 0;
              const cartCount = cart.filter(c => c.id === product.id).reduce((s, c) => s + c.quantity, 0);
              const inCart = cartCount > 0;
              const linkedArticle = stockByProdotto.get(product.id);

              return (
                <div
                  key={product.id}
                  onClick={() => isTrulyAvailable && handleProductClick(product)}
                  className={`bg-surface border p-4 rounded-[20px] flex flex-col justify-between gap-3 text-left transition-all active:scale-95 group shadow-xl min-h-36 relative overflow-hidden cursor-pointer ${
                    !isTrulyAvailable ? 'border-red-500/20 grayscale opacity-60 cursor-not-allowed'
                    : inCart ? 'border-gold/60 ring-2 ring-gold/20'
                    : 'border-surface-light hover:border-gold/40'
                  }`}
                >
                  {inCart && (
                    <div className="absolute top-2 right-2 z-10">
                      <span className="bg-gold text-black text-[12px] font-black px-2.5 py-0.5 rounded-full shadow-lg shadow-gold/30">×{cartCount}</span>
                    </div>
                  )}
                  <div>
                    <h3 className={`font-bold text-[17px] leading-tight break-words transition-colors ${inCart ? 'pr-8' : ''} ${isTrulyAvailable ? 'group-hover:text-gold' : 'text-gray-500 line-through'}`}>{product.nome}</h3>
                    <p className={`text-[12px] font-black uppercase tracking-widest mt-1 ${isTrulyAvailable ? 'text-gray-500' : 'text-red-500'}`}>
                      {product.categoria}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-between items-end gap-2">
                    <div className="flex flex-col">
                      <span className={`text-xl font-black ${isTrulyAvailable ? 'text-white' : 'text-gray-500'}`}>€{product.prezzo.toFixed(2)}</span>
                      {linkedArticle && (
                        <span className={`text-[12px] font-black uppercase tracking-wider ${linkedArticle.quantita <= (linkedArticle.soglia_minima || 0) ? 'text-rose-400' : 'text-sky-400'}`}>
                          Frigo: {linkedArticle.quantita}{linkedArticle.target_frigo ? `/${linkedArticle.target_frigo}` : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={(e) => { e.stopPropagation(); if (isTrulyAvailable) openCustomization(product); }}
                        aria-label={`Personalizza ${product.nome}`}
                        className={`w-10 h-10 flex items-center justify-center rounded-xl border transition-all active:scale-95 ${isTrulyAvailable ? 'bg-charcoal border-surface-light text-gold hover:bg-surface-light' : 'opacity-50'}`}
                      >
                        <Edit3 size={16} />
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); if (isTrulyAvailable) addToCart(product); }}
                        aria-label={`Aggiungi ${product.nome}`}
                        className="w-10 h-10 flex items-center justify-center rounded-xl bg-gold text-black font-bold shadow-lg shadow-gold/20 active:scale-95 transition-all hover:bg-gold-hover"
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            }
          })()}
        </div>
      </div>

      <aside className="w-full max-w-[450px] shrink-0 sm:portrait:w-[290px] md:portrait:w-[320px] md:landscape:w-[400px] lg:landscape:w-[420px] bg-surface flex flex-col min-h-0 border-l border-surface-light shadow-2xl relative overflow-hidden">
        {/* Decor */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-gold/5 blur-3xl pointer-events-none" />

        <header className="p-3 lg:px-4 border-b border-surface-light flex justify-between items-center bg-surface-light/20 relative z-10">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="w-10 h-10 bg-charcoal rounded-xl portrait:hidden flex items-center justify-center text-gold border border-surface-light">
              <Calculator className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-black text-white">Scontrino</h2>
          </div>
          <button
            onClick={() => setShowBillReview(true)}
            disabled={cart.length === 0}
            className="ml-auto mr-2 px-4 py-3 bg-charcoal border border-surface-light rounded-xl sm:rounded-2xl text-gray-200 font-bold text-sm hover:text-gold hover:border-gold/30 transition-all active:scale-95 disabled:opacity-30"
            title="Apri il riepilogo del conto"
          >
            Riepilogo
          </button>
          <button 
            onClick={clearCart}
            className="w-11 h-11 shrink-0 flex items-center justify-center bg-charcoal border border-surface-light rounded-xl text-gray-400 hover:text-red-500 hover:border-red-500/20 transition-all active:scale-90"
            title="Svuota carrello"
            aria-label="Svuota carrello"
          >
            <Trash2 className="w-4.5 h-4.5 sm:w-5.5 sm:h-5.5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-3 custom-scrollbar relative z-10">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-600 opacity-50">
              <ShoppingCart className="w-16 h-16 mb-4" />
              <p className="font-black uppercase tracking-widest text-[12px]">Aggiungi prodotti</p>
            </div>
          ) : (
            <div className="space-y-2">
              {cart.map(item => {
                const nuovi = pending.newQtyById.get(item.uniqueId) || 0;
                return (
                  // In orizzontale tutto su una riga; in verticale (colonna stretta) il nome sta sopra ai comandi
                  <div key={item.uniqueId} className={`bg-charcoal/50 border rounded-2xl p-2 border-l-4 flex flex-wrap landscape:flex-nowrap items-center gap-2 ${nuovi > 0 ? 'border-gold/50 border-l-gold' : 'border-surface-light border-l-surface-light'}`}>
                    <button onClick={() => editCartItem(item)} aria-label={`Modifica ${item.nome}`} className="basis-full landscape:basis-0 landscape:order-2 grow min-w-0 min-h-10 px-1 text-left active:opacity-70">
                      <span className="block font-bold text-white text-[15px] leading-snug line-clamp-2">
                        {item.nome}{'\u00A0'}<Edit3 size={12} className="inline text-gray-500" />
                      </span>
                      {(nuovi > 0 || item.addedIngredients.length > 0 || item.removedIngredients.length > 0 || item.notes) && (
                        <span className="flex flex-wrap gap-1 mt-1 text-[12px] font-bold leading-tight">
                          {nuovi > 0 && <span className="px-1.5 py-0.5 rounded-md bg-gold text-black">{nuovi === item.quantity ? 'nuovo' : `+${nuovi} nuovo`}</span>}
                          {item.addedIngredients.map(a => <span key={a.nome} className="text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">+{a.nome}</span>)}
                          {item.removedIngredients.map(r => <span key={r} className="text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded">NO {r}</span>)}
                          {item.notes && <span className="text-amber-400 italic w-full">{item.notes}</span>}
                        </span>
                      )}
                    </button>
                    <div className="landscape:order-1 flex items-center shrink-0 bg-surface rounded-xl border border-surface-light">
                      <button onClick={() => removeFromCart(item.uniqueId)} aria-label={`Togli un ${item.nome}`} className="w-10 h-10 flex items-center justify-center text-gray-300 active:scale-90"><Minus size={18} /></button>
                      <span className="w-6 text-center font-black text-white text-base tabular-nums">{item.quantity}</span>
                      <button onClick={() => addToCart(item)} aria-label={`Aggiungi un ${item.nome}`} className="w-10 h-10 flex items-center justify-center text-gold active:scale-90"><Plus size={18} /></button>
                    </div>
                    <p className="order-3 ml-auto shrink-0 text-white font-black text-[15px] tabular-nums">€{calculateItemPrice(item, ingredients).toFixed(2)}</p>
                    <button onClick={() => removeEntireItem(item.uniqueId)} aria-label={`Elimina ${item.nome}`} className="order-4 w-10 h-10 shrink-0 flex items-center justify-center text-gray-500 hover:text-red-500 active:scale-90">
                      <Trash2 size={17} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Total & Checkout */}
        <div className="p-3 sm:p-4 border-t border-surface-light bg-surface-light/10 relative z-10">

          {giaPagato > 0 && (
            <p className="mb-2 flex justify-between text-sm font-bold text-emerald-400"><span>Già pagato €{giaPagato.toFixed(2)}</span><span>Restano €{daIncassare.toFixed(2)}</span></p>
          )}
          {tableAllergie && (
            <p className="mb-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/40 text-red-300 text-sm font-bold flex items-center gap-2 break-words">
              <AlertTriangle size={16} className="shrink-0" /> <span className="min-w-0">Allergie: {tableAllergie}</span>
            </p>
          )}
          <div className="flex justify-between items-end mb-1">
            <span className="text-[12px] font-black text-gray-400 uppercase tracking-[.3em]">Totale</span>
            {scontoTipo ? (
              <div className="flex flex-col items-end">
                <span className="text-sm font-black text-gray-500 line-through">€{total.toFixed(2)}</span>
                <span className="text-3xl sm:text-4xl font-black text-white italic tracking-tighter leading-none">€<span className="text-gold">{discountedTotal.toFixed(2)}</span></span>
              </div>
            ) : (
              <span className="text-3xl sm:text-4xl font-black text-white italic tracking-tighter leading-none">€<span className="text-gold">{total.toFixed(2)}</span></span>
            )}
          </div>
          <div className="flex justify-end mb-2 sm:mb-3">
            <button
              type="button"
              onClick={openDiscountModal}
              disabled={cart.length === 0}
              className="min-h-9 text-[13px] font-bold text-gray-300 hover:text-gold disabled:opacity-30 disabled:pointer-events-none transition-all"
            >
              {scontoTipo ? `Sconto: ${scontoTipo === 'percentuale' ? scontoValore + '%' : '€' + scontoValore.toFixed(2)} · Modifica` : '+ Applica sconto'}
            </button>
          </div>

          {orderSuccess ? (
            <div className="w-full bg-emerald-500 text-black font-black text-base sm:text-lg py-3 sm:py-4 rounded-xl sm:rounded-2xl flex items-center justify-center gap-3 animate-in zoom-in">
              <CheckCircle className="w-4.5 h-4.5 sm:w-5 sm:h-5" /> OPERAZIONE COMPLETATA!
            </div>
          ) : (
              <div className="flex flex-col gap-1.5 sm:gap-2">
                {/* Ristampe: azioni secondarie, con conferma */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-bold text-gray-500 mr-1">Ristampa</span>
                  {(['tutto', 'cucina', 'sala'] as const).map(kind => (
                    <button
                      key={kind}
                      onClick={() => void reprint(kind)}
                      disabled={cart.length === 0 || !!printBusy}
                      className="flex-1 bg-charcoal hover:bg-surface-light text-gray-300 font-bold text-xs py-2 rounded-xl border border-surface-light transition-all active:scale-95 flex items-center justify-center gap-1 disabled:opacity-30"
                    >
                      <Printer className="w-3 h-3" /> {kind === 'tutto' ? (printBusy === 'comanda' ? '…' : 'Tutto') : kind === 'cucina' ? 'Cucina' : 'Sala'}
                    </button>
                  ))}
                </div>
                {tableId ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={handleUpdateBill}
                      disabled={cart.length === 0 || finishingOrder || !pending.dirty}
                      className={`w-full font-black text-sm py-3 rounded-2xl border transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-60 ${pending.dirty ? 'bg-amber-500/15 text-amber-200 border-amber-500/50 hover:bg-amber-500/25' : 'bg-surface-light text-gray-400 border-surface-light'}`}
                      title="Manda in cucina i piatti nuovi (stampa solo le aggiunte)"
                    >
                      {pending.count > 0
                        ? <>Invia · {pending.count} {pending.count === 1 ? 'nuovo' : 'nuovi'} <ChefHat size={16} /></>
                        : pending.dirty ? <>Salva modifiche <Save size={16} /></> : <>Tutto inviato <CheckCircle size={16} /></>}
                    </button>
                    <button
                      onClick={handleHoldBill}
                      disabled={cart.length === 0 || finishingOrder}
                      className="w-full bg-surface-light hover:bg-white/10 text-amber-500 font-black text-xs py-3 rounded-2xl border border-surface-light transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
                      title="Metti in sospeso e libera lo schermo"
                    >
                      Metti in Sospeso <Pause size={16} />
                    </button>
                  </div>
                  <button
                    onClick={() => setPaymentChoiceOpen(true)}
                    disabled={cart.length === 0 || finishingOrder}
                    className="w-full bg-gold hover:bg-gold-hover text-black font-black text-lg py-3 rounded-2xl shadow-lg shadow-gold/20 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 disabled:grayscale"
                  >
                    {finishingOrder ? <>Attendi...</> : <>Chiudi Conto <CheckCircle size={20} /></>}
                  </button>
                </>
              ) : (
                <div className="flex flex-col gap-2">
                  <button
                    onClick={handleHoldBill}
                    disabled={cart.length === 0 || finishingOrder}
                    className="w-full bg-surface-light hover:bg-white/10 text-amber-500 font-black text-xs py-3 rounded-2xl border border-surface-light transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    Metti in Sospeso <Pause size={16} />
                  </button>
                  <button
                    onClick={() => setPaymentChoiceOpen(true)}
                    disabled={cart.length === 0 || finishingOrder}
                    className="w-full bg-gold hover:bg-gold-hover text-black font-black text-base py-3 rounded-2xl shadow-lg shadow-gold/20 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 disabled:grayscale"
                  >
                    {finishingOrder ? <>Attendi...</> : <>Chiudi Conto <CheckCircle size={20} /></>}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      </div>

      {/* Payment Split Modal */}
      {isSplitModalOpen && (
        <div className="fixed inset-0 z-[110] flex justify-center p-4 overflow-y-auto bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-surface border border-surface-light w-full max-w-xl my-auto rounded-[40px] shadow-2xl p-6 md:p-10">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-4xl font-black italic uppercase text-white tracking-tighter">Divisione <span className="text-gold">Conto</span></h2>
                <p className="text-[12px] font-black text-gray-500 uppercase tracking-widest mt-1">Seleziona come dividere il totale di €{total.toFixed(2)}</p>
              </div>
              <button onClick={() => setIsSplitModalOpen(false)} className="p-4 bg-charcoal rounded-2xl text-gray-500 hover:text-white border border-surface-light"><X size={24} /></button>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-10">
              <button 
                onClick={() => setSplitType('EQUAL')}
                className={`p-6 rounded-3xl border-2 flex flex-col items-center gap-4 transition-all ${splitType === 'EQUAL' ? 'bg-gold/10 border-gold text-gold shadow-xl' : 'bg-charcoal border-surface-light text-gray-500'}`}
              >
                <div className="w-12 h-12 rounded-2xl bg-surface flex items-center justify-center text-xl font-black italic">1/2</div>
                <div className="text-center">
                  <div className="text-xs font-black uppercase tracking-widest">In due</div>
                  <div className="text-[12px] opacity-60 mt-1">€{(discountedTotal / 2).toFixed(2)} a testa</div>
                </div>
              </button>

              <button 
                onClick={() => setSplitType('GUESTS')}
                className={`p-6 rounded-3xl border-2 flex flex-col items-center gap-4 transition-all ${splitType === 'GUESTS' ? 'bg-gold/10 border-gold text-gold shadow-xl' : 'bg-charcoal border-surface-light text-gray-500'}`}
              >
                <Users size={32} />
                <div className="text-center">
                  <div className="text-xs font-black uppercase tracking-widest">Per Coperti</div>
                  <div className="text-[12px] opacity-60 mt-1">Diviso {tableClienti || 1} persone</div>
                </div>
              </button>

              <div className={`col-span-2 p-6 rounded-3xl border-2 flex items-center justify-between transition-all ${splitType === 'CUSTOM' ? 'bg-gold/10 border-gold text-gold shadow-xl' : 'bg-charcoal border-surface-light text-gray-500'}`}>
                <div className="flex items-center gap-4">
                  <button onClick={() => setSplitType('CUSTOM')} className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black ${splitType === 'CUSTOM' ? 'bg-gold text-black' : 'bg-surface'}`}>N</button>
                  <div>
                    <div className="text-xs font-black uppercase tracking-widest">Dividi per numero...</div>
                    {splitType === 'CUSTOM' && <div className="text-[12px] opacity-60 mt-1">€{(discountedTotal / customSplitCount).toFixed(2)} a testa</div>}
                  </div>
                </div>
                {splitType === 'CUSTOM' && (
                  <div className="flex items-center gap-4 bg-charcoal p-2 rounded-2xl border border-surface-light">
                    <button onClick={() => setCustomSplitCount(Math.max(1, customSplitCount - 1))} className="p-2 text-gold"><Minus size={16} /></button>
                    <span className="text-xl font-black italic text-white w-8 text-center">{customSplitCount}</span>
                    <button onClick={() => setCustomSplitCount(customSplitCount + 1)} className="p-2 text-gold"><Plus size={16} /></button>
                  </div>
                )}
              </div>
            </div>

            {/* Per piatto: ognuno paga il suo, il resto rimane sul tavolo */}
            <button
              onClick={() => { setSplitType('ITEMS'); setItemSelection({}); }}
              className={`w-full -mt-6 mb-6 p-5 rounded-3xl border-2 flex items-center gap-4 text-left transition-all ${splitType === 'ITEMS' ? 'bg-gold/10 border-gold text-gold shadow-xl' : 'bg-charcoal border-surface-light text-gray-500'}`}
            >
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${splitType === 'ITEMS' ? 'bg-gold text-black' : 'bg-surface'}`}><Receipt size={22} /></div>
              <div>
                <div className="text-xs font-black uppercase tracking-widest">Per piatto</div>
                <div className="text-[12px] opacity-70 mt-1">Ognuno paga quello che ha preso, il resto rimane sul tavolo</div>
              </div>
            </button>

            {splitType === 'ITEMS' && (() => {
              const { paid } = applyItemSplit(cart, itemSelection);
              const amount = splitAmount(paid, ingredients, discountRatio);
              const tutti = paid.reduce((n, i) => n + i.quantity, 0) === cart.reduce((n, i) => n + i.quantity, 0);
              return (
                <div className="mb-6">
                  <div className="max-h-[40vh] overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
                    {cart.map(item => {
                      const sel = itemSelection[item.uniqueId] || 0;
                      const unit = calculateItemPrice({ ...item, quantity: 1 }, ingredients);
                      const setSel = (n: number) => setItemSelection(prev => ({ ...prev, [item.uniqueId]: Math.max(0, Math.min(item.quantity, n)) }));
                      return (
                        <div key={item.uniqueId} className={`flex items-center gap-3 rounded-2xl border px-3 py-2 ${sel > 0 ? 'border-gold/60 bg-gold/5' : 'border-surface-light bg-charcoal'}`}>
                          <button onClick={() => setSel(sel > 0 ? 0 : item.quantity)} className="flex-1 min-w-0 text-left">
                            <p className="font-bold text-white truncate">{item.nome}</p>
                            <p className="text-xs text-gray-400">€{unit.toFixed(2)} cad. · al tavolo {item.quantity}</p>
                          </button>
                          {item.quantity > 1 ? (
                            <div className="flex items-center bg-surface rounded-xl border border-surface-light shrink-0">
                              <button onClick={() => setSel(sel - 1)} className="w-9 h-9 flex items-center justify-center text-gray-300"><Minus size={16} /></button>
                              <span className="w-10 text-center font-black text-white tabular-nums">{sel}/{item.quantity}</span>
                              <button onClick={() => setSel(sel + 1)} className="w-9 h-9 flex items-center justify-center text-gray-300"><Plus size={16} /></button>
                            </div>
                          ) : (
                            <span className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 ${sel > 0 ? 'bg-gold border-gold text-black' : 'border-surface-light'}`}>{sel > 0 && <CheckCircle size={16} />}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between mt-4 mb-3">
                    <span className="text-sm text-gray-400">{paid.length === 0 ? 'Tocca i piatti di chi paga' : tutti ? 'Tutto il conto' : 'Da pagare ora'}</span>
                    <span className="text-3xl font-black text-gold tabular-nums">€{amount.toFixed(2)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button onClick={() => startItemPayment('cash')} disabled={paid.length === 0 || finishingOrder} className="py-4 rounded-2xl bg-gold text-black font-black active:scale-95 disabled:opacity-30">Contanti</button>
                    <button onClick={() => startItemPayment('card')} disabled={paid.length === 0 || finishingOrder} className="py-4 rounded-2xl bg-sky-500 text-white font-black flex items-center justify-center gap-2 active:scale-95 disabled:opacity-30"><CreditCard size={18} /> Carta</button>
                  </div>
                </div>
              );
            })()}

            {splitType !== 'ITEMS' && <button 
              onClick={() => {
                const parts = splitType === 'EQUAL' ? 2 : splitType === 'GUESTS' ? (tableClienti || 1) : customSplitCount;
                setSplitResult({ parts, eachAmount: discountedTotal / parts });
              }}
              disabled={splitType === 'NONE' || finishingOrder}
              className="w-full bg-gold hover:bg-gold-hover text-black font-black py-6 rounded-3xl text-xl shadow-2xl shadow-gold/20 active:scale-95 transition-all disabled:opacity-30"
            >
              PROCEDI AL PAGAMENTO DIVISO
            </button>}
          </div>
        </div>
      )}

      {/* Split Result Confirmation */}
      {splitResult && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-surface border border-surface-light w-full max-w-md rounded-[40px] shadow-2xl overflow-hidden p-10 text-center">
            <div className="w-16 h-16 rounded-full bg-gold/20 flex items-center justify-center mx-auto mb-6">
              <Calculator size={32} className="text-gold" />
            </div>
            <h2 className="text-3xl font-black italic uppercase text-white tracking-tighter mb-2">Conto Diviso</h2>
            <p className="text-[12px] font-black text-gray-500 uppercase tracking-widest mb-8">
              {splitResult.parts} quote da €{discountedTotal.toFixed(2)}
            </p>

            <div className="bg-charcoal border border-surface-light rounded-3xl p-6 mb-8">
              <p className="text-[12px] font-black text-gray-500 uppercase tracking-widest mb-2">Importo per quota</p>
              <p className="text-5xl font-black italic text-gold">€{splitResult.eachAmount.toFixed(2)}</p>
              <p className="text-xs text-gray-500 mt-2">× {splitResult.parts} persone</p>
            </div>

            <div className="flex flex-col gap-3">
              <button
                onClick={() => openCardPayment(splitResult.parts)}
                disabled={finishingOrder}
                className="w-full bg-sky-500 hover:bg-sky-400 text-white font-black py-5 rounded-3xl text-base shadow-xl shadow-sky-500/20 active:scale-95 transition-all disabled:opacity-30 flex items-center justify-center gap-2 uppercase tracking-widest"
              >
                <CreditCard size={18} /> PAGA CON CARTA
              </button>
              <div className="flex gap-3">
                <button
                  onClick={() => setSplitResult(null)}
                  className="flex-1 bg-charcoal border border-surface-light text-gray-300 font-black py-4 rounded-2xl text-sm uppercase tracking-widest hover:bg-surface-light active:scale-95 transition-all"
                >
                  INDIETRO
                </button>
                <button
                  onClick={() => {
                    // Una quota alla volta: prima se ne incassava una sola e il conto si chiudeva
                    setQuoteContanti(splitResult.parts);
                    setIncassatoQuote(0);
                    setCashPaymentAmount(quotaRomana(discountedTotal, splitResult.parts));
                    setSplitResult(null);
                    setIsSplitModalOpen(false);
                    setCashPaymentOpen(true);
                  }}
                  disabled={finishingOrder}
                  className="flex-[2] bg-gold hover:bg-gold-hover text-black font-black py-4 rounded-2xl text-sm shadow-xl shadow-gold/20 active:scale-95 transition-all disabled:opacity-30 uppercase tracking-widest"
                >
                  CONTANTE
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Discount Modal */}
      {discountModalOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-surface border border-surface-light w-full max-w-sm rounded-[40px] shadow-2xl overflow-hidden p-8">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-black italic uppercase text-white tracking-tighter">Applica <span className="text-gold">Sconto</span></h2>
              <button onClick={() => setDiscountModalOpen(false)} className="p-2 bg-charcoal rounded-xl text-gray-500 hover:text-white border border-surface-light">
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-4">
              <button
                type="button"
                onClick={() => setDiscountDraftTipo('percentuale')}
                className={`py-3 rounded-2xl border font-black text-sm uppercase tracking-widest transition-all ${
                  discountDraftTipo === 'percentuale' ? 'bg-gold border-gold text-black' : 'bg-charcoal border-surface-light text-gray-500'
                }`}
              >
                Percentuale %
              </button>
              <button
                type="button"
                onClick={() => setDiscountDraftTipo('fisso')}
                className={`py-3 rounded-2xl border font-black text-sm uppercase tracking-widest transition-all ${
                  discountDraftTipo === 'fisso' ? 'bg-gold border-gold text-black' : 'bg-charcoal border-surface-light text-gray-500'
                }`}
              >
                Importo €
              </button>
            </div>

            <div className="w-full bg-charcoal border border-surface-light rounded-2xl p-4 mb-4 text-right text-4xl font-black italic text-gold tabular-nums">
              {discountDraftValue || '0'}{discountDraftTipo === 'percentuale' ? '%' : '€'}
            </div>

            <NumericKeypad
              value={discountDraftValue}
              onChange={setDiscountDraftValue}
              allowDecimal={discountDraftTipo === 'fisso'}
              className="mb-4"
            />

            <div className="flex gap-3">
              {scontoTipo && (
                <button
                  onClick={removeDiscount}
                  className="flex-1 bg-charcoal border border-red-500/20 text-red-400 font-black py-4 rounded-2xl text-xs uppercase tracking-widest hover:bg-red-500/10 active:scale-95 transition-all"
                >
                  Rimuovi
                </button>
              )}
              <button
                onClick={applyDiscount}
                disabled={!discountDraftValue || parseFloat(discountDraftValue) <= 0}
                className="flex-[2] bg-gold hover:bg-gold-hover text-black font-black py-4 rounded-2xl text-sm shadow-xl shadow-gold/20 active:scale-95 transition-all disabled:opacity-30 uppercase tracking-widest"
              >
                Applica
              </button>
            </div>
          </div>
        </div>
      )}

      <ProductCustomizationModal
        isOpen={isModalOpen}
        editingItem={editingItem}
        ingredients={ingredients}
        products={products}
        variant="desktop"
        onClose={() => setIsModalOpen(false)}
        onSave={saveCustomization}
         onDuettoSave={(item, pairedId) => {
          const product = products.find(p => p.id === pairedId);
          if (product) {
            const pairedItem: CustomizedItem = {
              ...product,
              quantity: 1,
              addedIngredients: [],
              removedIngredients: [],
              notes: `DUETTO CON: ${item.nome}`,
              portata: item.portata ?? currentPortata,
              uniqueId: newUniqueId(),
            };
            setCart(prev => [...prev, item, pairedItem]);
          }
          setIsModalOpen(false);
          setEditingItem(null);
        }}
      />

      <PaninoBuilderModal
        isOpen={paninoModalOpen}
        products={products}
        currentPortata="1"
        variant="pos"
        onClose={() => setPaninoModalOpen(false)}
        onSave={addPaninoToCart}
      />
      <CustomItemModal
        isOpen={customItemModalOpen}
        currentPortata={currentPortata}
        onClose={() => setCustomItemModalOpen(false)}
        onSave={addPaninoToCart}
      />
      <BillsHistoryModal open={billsDayOpen} onClose={() => setBillsDayOpen(false)} variant="day" onSelect={resumeOrder} />
      <BillsHistoryModal
        open={billsTableOpen}
        onClose={() => setBillsTableOpen(false)}
        variant="table"
        tableName={tableName}
        onSelect={resumeOrder}
      />
      <BillsHistoryModal
        open={billsSuspendedOpen}
        onClose={() => setBillsSuspendedOpen(false)}
        variant="suspended"
        onSelect={resumeOrder}
      />
      <PaymentChoiceModal
        open={paymentChoiceOpen}
        total={daIncassare}
        onClose={() => setPaymentChoiceOpen(false)}
        onCash={() => { setPaymentChoiceOpen(false); setQuoteContanti(0); setCashPaymentAmount(daIncassare); setCashPaymentOpen(true); }}
        onCard={() => { setPaymentChoiceOpen(false); openCardPayment(); }}
      />
      <CashPaymentModal
        key={quoteContanti}
        open={cashPaymentOpen}
        total={cashPaymentAmount}
        loading={finishingOrder}
        onClose={() => { setCashPaymentOpen(false); setItemSplitPaying(null); setQuoteContanti(0); }}
        onConfirm={() => {
          if (quoteContanti > 1) {
            const incassato = roundCents(incassatoQuote + cashPaymentAmount);
            const mancano = quoteContanti - 1;
            setIncassatoQuote(incassato);
            setQuoteContanti(mancano);
            setCashPaymentAmount(quotaRomana(roundCents(discountedTotal - incassato), mancano));
            toast.addToast({ type: 'success', title: `Quota pagata: €${cashPaymentAmount.toFixed(2)}`, message: mancano === 1 ? 'Manca l\'ultima.' : `Ne mancano ${mancano}.`, duration: 3000 });
            return;
          }
          const importo = roundCents((quoteContanti === 1 ? incassatoQuote : 0) + cashPaymentAmount);
          setQuoteContanti(0);
          setCashPaymentOpen(false); if (itemSplitPaying) void finishItemSplit(); else void handleFinishOrder({ importo, metodo: 'contanti' }); }}
      />
      <CardPaymentModal
        open={cardPaymentOpen}
        totalAmount={itemSplitPaying ? itemSplitPaying.amount : cardPaymentTotal}
        splitParts={cardPaymentSplitParts}
        label={tableName || 'POS'}
        fiscalItems={(itemSplitPaying ? itemSplitPaying.paid : cart).map(item => ({
          nome:     item.nome,
          prezzo:   calculateItemPrice(item, ingredients),
          quantita: item.quantity,
          iva:      '10',
        }))}
        onClose={() => { setCardPaymentOpen(false); setCardPaymentSplitParts(undefined); setItemSplitPaying(null); }}
        onAllPaid={handleCardAllPaid}
      />
    </>
  );
}
