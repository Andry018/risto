import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import type { Product, Ingredient, Tavolo, Order, OrderCarrelloItem, CustomizedItem, Portata, Reservation } from '../types/entities';
import { newUniqueId } from '../lib/id';
import { MOCK_PRODUCTS, MOCK_INGREDIENTS, MOCK_TABLES } from '../lib/MockData';
import { RefreshCw, X } from 'lucide-react';
import BillsHistoryModal from './BillsHistoryModal';
import ChangelogModal from './ChangelogModal';
import { staffLogout, getCurrentUser, requireManagerPin } from '../lib/staffAuth';
import { printKitchenViaAgent, printSalaViaAgent, printPreContoViaAgent, printErrorMessage, comandaNotPrintedToast, isPrintQueued } from '../lib/lanPrint';
import { getPrintAgentUrl, getPrinterIp, getPrinterPort } from '../lib/printConfig';
import { syncManager } from '../lib/OfflineSync';
import { calculateItemPrice, roundCents } from '../lib/priceUtils';
import { giaPagato } from '../lib/conto';
import { conCoperti, COPERTO } from '../lib/coperti';
import { durataBreve, minutiDa } from '../lib/tableStatus';
import { cambiaDivisione, divisionePossibile } from '../lib/tavoliDivisi';
import { euro } from './sala/ui';
import { baseDa, nonInviati, riallinea, type BaseComanda } from '../lib/comanda';
import { applySconto, scontoFromOrder, scontoLabel, scontoToOrder, NESSUNO_SCONTO, type Sconto } from '../lib/sconto';
import { getItemKey, qtyByKey, computePending } from '../lib/orderPending';
import ProductCustomizationModal from './ProductCustomizationModal';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmModal';
import {
  addedIngredientsFromStoredOrderLine,
  calculateRemovalsPrice,
  findProductForOrderLine,
} from '../lib/orderCarrelloMap';
import SyncStatusIndicator from './SyncStatusIndicator';
import PrinterStatusBadge from './PrinterStatusBadge';
import { parseAperturaFromNote, setAperturaInNote, clearAperturaInNote } from '../lib/tableUtils';
import { notifyNewOrder } from '../lib/notify';
import BarraTelefono, { type SezioneTelefono } from './cameriere/BarraTelefono';
import SalaTelefono, { type ContoTavolo } from './cameriere/SalaTelefono';
import ArriviTelefono from './cameriere/ArriviTelefono';
import AltroTelefono from './cameriere/AltroTelefono';
import ContoTelefono from './cameriere/ContoTelefono';
import MenuTelefono from './cameriere/MenuTelefono';
import { AzioniTavolo, FoglioAllergie, FoglioCoperti, FoglioSposta, type AzioneTavolo } from './cameriere/FogliTavolo';
import Dialog from './Dialog';
import PaninoBuilderModal from './PaninoBuilderModal';
import CustomItemModal from './CustomItemModal';
import { hasTurno, toggleTurno } from '../lib/turni';
import { toLocalISODate } from '../lib/dateUtils';
import { confirmedFor, pickReservation, syncTableReservationStatus } from '../lib/tableReservations';
import { useRearScreen } from '../lib/rearScreen';

/** Righe salvate sull'ordine → righe del carrello, con prodotto e ingredienti del menu di adesso. */
function carrelloDaOrdine(righe: OrderCarrelloItem[] | null | undefined, prods: Product[], ings: Ingredient[]): CustomizedItem[] {
  return (righe || []).map(item => {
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
      uniqueId: newUniqueId(),
    };
  });
}

/** Quello che finisce in stampa: il conto a schermo, o quello salvato se il tavolo non è aperto. */
interface DaStampare { nome: string; coperti: number; allergie: string; cart: CustomizedItem[]; pieno: number; totale: number; sconto: Sconto; pagato: number }

type FoglioAperto = { tipo: 'azioni' | 'coperti' | 'allergie' | 'sposta' | 'storico'; id: string } | { tipo: 'apri'; id: string; coperti: number; prenotazione?: Reservation };

/** Comanda lasciata a metà. `inviati` = quantità già sul conto quando è stata messa da parte: riaprendola si
 *  capisce cosa è davvero nuovo, anche se nel frattempo il conto è cambiato. */
interface Bozza { cart: CustomizedItem[]; covers: number; inviati: Map<string, number> }

export default function WaiterMobileView() {
  const navigate = useNavigate();
  const [tables, setTables] = useState<Tavolo[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [cart, setCart] = useState<CustomizedItem[]>([]);
  const [selectedTable, setSelectedTable] = useState<Tavolo | null>(null);
  const [activeRoom, setActiveRoom] = useState<string>('Principale');
  const [currentPortata, setCurrentPortata] = useState<Portata>('1');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'MENU' | 'RIEPILOGO'>('MENU');
  const [activeSection, setActiveSection] = useState<SezioneTelefono>('sala');

  // Customization state
  const [editingItem, setEditingItem] = useState<CustomizedItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [foglio, setFoglio] = useState<FoglioAperto | null>(null);

  const [billsDayOpen, setBillsDayOpen] = useState(false);
  const [orderActionBusy, setOrderActionBusy] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [tableApertura, setTableApertura] = useState<Record<string, string>>({});
  const [transferBusy, setTransferBusy] = useState(false);
  const currentUser = getCurrentUser();
  const [tableDrafts, setTableDrafts] = useState<Record<string, Bozza>>({});
  const [conti, setConti] = useState<Record<string, ContoTavolo>>({});
  const [paninoModalOpen, setPaninoModalOpen] = useState(false);
  const [customItemModalOpen, setCustomItemModalOpen] = useState(false);
  const [turnoModalOpen, setTurnoModalOpen] = useState(false);
  const [turnoTick, setTurnoTick] = useState(0);
  /** Sconto messo dalla cassa sull'ordine: qui non si modifica, ma va rispettato nei totali */
  const [sconto, setSconto] = useState<Sconto>(NESSUNO_SCONTO);
  /** Parti di conto già pagate in cassa (conto diviso) */
  const [pagato, setPagato] = useState(0);
  const [pullRefreshDistance, setPullRefreshDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const pullStartY = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Reservation state
  const [showChangelog, setShowChangelog] = useState(false);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [reservationModal, setReservationModal] = useState<{ table?: Tavolo; reservation?: Reservation; open: boolean }>({ open: false });
  const [resForm, setResForm] = useState<Partial<Reservation>>({ nome: '', data: toLocalISODate(), ora: '20:00', persone: 2, note: '' });

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  const lastMenuFetchRef = useRef(0);

  useEffect(() => {
    const handleSyncChange = () => {
      setPendingSyncCount(syncManager.getPendingCount());
      if (daRileggereRef.current && selectedTableRef.current) void loadOpenOrderForTableRef.current(selectedTableRef.current, { skipIfDirty: true });
    };
    window.addEventListener('sync-status-changed', handleSyncChange);
    return () => window.removeEventListener('sync-status-changed', handleSyncChange);
  }, []);

  /** Salva la nota allergie sul tavolo (DB): la vedono cassa e altri telefoni e resta dopo un ricaricamento. */
  function saveAllergie(table: Tavolo, allergie: string) {
    setFoglio(null);
    if (allergie === (table.allergie || '')) return;
    setTables(prev => prev.map(t => t.id === table.id ? { ...t, allergie } : t));
    setSelectedTable(prev => prev && prev.id === table.id ? { ...prev, allergie } : prev);
    if (IS_DEMO_MODE) return;
    localUpdateTavoliRef.current = true;
    void syncManager.pushTableUpdate(table.id, { allergie });
  }

  /** Stampa in corso (comanda o pre-conto): blocca i pulsanti, così più tocchi non mandano più stampe. */
  const [printBusy, setPrintBusy] = useState<null | 'comanda' | 'conto'>(null);

  /** Ristampa TUTTA la comanda (cucina + sala): azione secondaria, chiede conferma per evitare doppioni in cucina. */
  const handlePrint = async (table: Tavolo) => {
    if (printBusy) return;
    const conto = await contoDaStampare(table);
    if (!conto) return;
    const aperto = selectedTable?.id === table.id;
    const ok = await confirm({
      title: 'Ristampare tutta la comanda?',
      message: 'La cucina riceverà di nuovo TUTTI i piatti del tavolo. Per mandare solo le aggiunte usa Invia.',
      confirmLabel: 'Ristampa tutto',
      cancelLabel: 'Annulla',
    });
    if (!ok) return;
    setPrintBusy('comanda');
    const salaCats = ['Bevande', 'Dolce', 'Dolci', 'Caffè e Liquori'];
    const tableName = conto.nome;

    // STAMPA = ristampa SEMPRE tutto il carrello (escluso Servizio/Coperto)
    const itemsToPrint = conto.cart.filter(i => i.categoria !== 'Servizio');
    const cucinaItems = itemsToPrint.filter(i => !salaCats.includes(i.categoria));
    const salaItems = itemsToPrint.filter(i => salaCats.includes(i.categoria));
    try {
      const orderTime = new Date().toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      // Cucina e sala sempre tutte e due: se la prima non esce la seconda va provata lo stesso
      const failed: string[] = [];
      let reason: unknown;
      if (cucinaItems.length > 0) {
        await printKitchenViaAgent(cucinaItems, tableName, getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), orderTime, conto.allergie || undefined)
          .catch((e: unknown) => { failed.push('cucina'); reason = e; });
      }
      if (salaItems.length > 0) {
        await printSalaViaAgent(salaItems, tableName, getPrintAgentUrl(), getPrinterIp(), getPrinterPort())
          .catch((e: unknown) => { failed.push('sala'); reason = e; });
      }
      if (failed.length > 0) throw reason;
      toast.addToast({
        type: 'success',
        title: 'Comanda stampata',
        message: 'Cucina e sala inviate alla stampante LAN.',
        duration: 2500,
      });
      if (aperto) await saveOrder(true);
    } catch (error) {
      console.error('Print failed:', error);
      toast.addToast({
        type: isPrintQueued(error) ? 'warning' : 'error',
        title: isPrintQueued(error) ? 'Comanda in attesa di stampa' : 'Stampa non riuscita',
        message: printErrorMessage(error),
        duration: isPrintQueued(error) ? 10000 : 4500,
      });
      // In attesa = uscirà comunque: l'ordine va salvato come se fosse stampato
      if (aperto && isPrintQueued(error)) await saveOrder(true);
    } finally {
      setPrintBusy(null);
    }
  };

  const toast = useToast();
  const { confirm } = useConfirm();

  /** Il conto del tavolo: quello a schermo se è aperto, altrimenti quello salvato. null = niente da stampare. */
  async function contoDaStampare(table: Tavolo): Promise<DaStampare | null> {
    const base = { nome: table.nome, coperti: table.clienti || 0, allergie: table.allergie || '' };
    if (selectedTable?.id === table.id) {
      if (cart.length > 0) return { ...base, cart, pieno: fullTotal, totale: total, sconto, pagato };
    } else if (supabase) {
      const { data, error } = await supabase.from('ordini').select('*').eq('nome_cliente', table.nome).eq('status', 'IN_ATTESA')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (error) {
        toast.addToast({ type: 'error', title: 'Conto non letto', message: 'Controlla la connessione e riprova.', duration: 4000 });
        return null;
      }
      if (data?.carrello?.length) {
        const righe = carrelloDaOrdine(data.carrello, products, ingredients);
        return {
          ...base, cart: righe, pieno: roundCents(righe.reduce((s, i) => s + calculateItemPrice(i, ingredients), 0)),
          totale: Number(data.totale), sconto: scontoFromOrder(data), pagato: giaPagato(data),
        };
      }
    }
    toast.addToast({ type: 'info', title: 'Niente da stampare', message: `${table.nome} non ha ancora una comanda.`, duration: 3000 });
    return null;
  }

  const handlePreConto = async (table: Tavolo) => {
    if (printBusy) return;
    const conto = await contoDaStampare(table);
    if (!conto) return;
    setPrintBusy('conto');
    try {
      await printPreContoViaAgent(
        conto.cart,
        conto.nome,
        conto.totale,
        getPrintAgentUrl(),
        getPrinterIp(),
        getPrinterPort(),
        conto.coperti,
        conto.cart.map(item => item.removedIngredients.reduce((s, rName) => {
          const ing = ingredients.find(i => i.nome.toLowerCase() === rName.toLowerCase());
          return s + (ing?.prezzo_rimozione || 0);
        }, 0)),
        { discount: roundCents(conto.pieno - conto.totale), discountLabel: scontoLabel(conto.sconto), paid: conto.pagato },
      );
      toast.addToast({ type: 'success', title: 'Pre-conto stampato', message: 'Conto non fiscale inviato alla stampante.', duration: 2500 });
    } catch (error) {
      toast.addToast({ type: 'error', title: 'Stampa non riuscita', message: printErrorMessage(error), duration: 4500 });
    } finally {
      setPrintBusy(null);
    }
  };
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
  /** Numero dell'ultima lettura dei tavoli partita */
  const letturaRef = useRef(0);

  productsRef.current = products;
  ingredientsRef.current = ingredients;
  selectedTableRef.current = selectedTable;
  cartRef.current = cart;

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
      const mappedCart = carrelloDaOrdine(data.carrello, prods, ings);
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
  loadOpenOrderForTableRef.current = loadOpenOrderForTable;

  /** true se il carrello differisce dall'ultimo salvataggio (stesse chiavi del delta di stampa) */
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

  async function fetchTables() {
    if (IS_DEMO_MODE) {
      setTables(MOCK_TABLES);
      return;
    }
    const sb = supabase;
    if (!sb) return;
    const n = ++letturaRef.current;
    const [t, o] = await Promise.all([
      sb.from('tavoli').select('*').order('nome', { ascending: true }),
      sb.from('ordini').select('*').eq('status', 'IN_ATTESA').order('created_at', { ascending: false }),
    ]);
    // Una risposta più vecchia arrivata in ritardo non deve coprire quella nuova
    if (!t.data || n !== letturaRef.current) return;
    // Sopra ai dati del server quello che è ancora in coda: senza rete un tavolo chiuso non ricompare aperto
    const { tavoli, ordini } = syncManager.overlay(t.data as Tavolo[], (o.data ?? []) as Order[]);
    setTables(tavoli);
    const nuovi: Record<string, ContoTavolo> = {};
    const primo: Record<string, string> = {};
    for (const ord of ordini) {
      const c = nuovi[ord.nome_cliente] ?? { piatti: 0, totale: 0, pagato: 0 };
      nuovi[ord.nome_cliente] = {
        piatti: c.piatti + (ord.carrello || []).filter(i => i.nome !== COPERTO).reduce((s, i) => s + (i.quantity || 1), 0),
        totale: roundCents(c.totale + Number(ord.totale)),
        pagato: roundCents(c.pagato + giaPagato(ord)),
      };
      if (ord.created_at) primo[ord.nome_cliente] = ord.created_at;   // dal più recente: resta il più vecchio
    }
    if (o.data) setConti(nuovi);
    const aperture: Record<string, string> = {};
    for (const tav of tavoli) {
      const quando = tav.status === 'OCCUPATO' ? parseAperturaFromNote(tav.note) || primo[tav.nome] : undefined;
      if (quando) aperture[tav.id] = quando;
    }
    setTableApertura(aperture);
  }

  async function fetchProducts() {
    if (IS_DEMO_MODE) {
      setProducts(MOCK_PRODUCTS);
      return;
    }
    if (!supabase) return;
    const { data } = await supabase.from('prodotti').select('*').order('nome', { ascending: true });
    if (data) setProducts(data);
  }

  async function fetchIngredients() {
    if (IS_DEMO_MODE) {
      setIngredients(MOCK_INGREDIENTS);
      return;
    }
    if (!supabase) return;
    const { data } = await supabase.from('ingredienti').select('*');
    if (data) setIngredients(data);
  }

  async function fetchInitialData() {
    await Promise.all([fetchTables(), fetchProducts(), fetchIngredients()]);
    setLoading(false);
  }

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchInitialData();
    setIsRefreshing(false);
  };

  const handleTouchStartPull = (e: React.TouchEvent) => {
    if (selectedTable) return;
    // Solo dalla cima di una lista: scorrendo in su da metà elenco non si ricarica
    const lista = e.target instanceof Element ? e.target.closest('[data-scorre]') : null;
    pullStartY.current = lista && lista.scrollTop === 0 ? e.touches[0].clientY : 0;
  };

  const handleTouchMovePull = (e: React.TouchEvent) => {
    if (!pullStartY.current || selectedTable) return;
    const diff = e.touches[0].clientY - pullStartY.current;
    if (diff > 0) {
      setPullRefreshDistance(Math.min(diff * 0.4, 100));
    }
  };

  const handleTouchEndPull = () => {
    if (pullRefreshDistance >= 70 && !selectedTable) {
      void handleRefresh();
    }
    pullStartY.current = 0;
    setPullRefreshDistance(0);
  };

  useEffect(() => {
    void fetchInitialData();
    void fetchReservationsForDate();
    if (!supabase) return;
    const sb = supabase;
    const tablesChannel = sb.channel('public:tavoli-waiter').on('postgres_changes', { event: '*', schema: 'public', table: 'tavoli' }, () => void fetchTables()).subscribe();
    const productsChannel = sb.channel('public:prodotti-waiter').on('postgres_changes', { event: '*', schema: 'public', table: 'prodotti' }, () => void fetchProducts()).subscribe();
    const ingredientsChannel = sb.channel('public:ingredienti-waiter').on('postgres_changes', { event: '*', schema: 'public', table: 'ingredienti' }, () => void fetchIngredients()).subscribe();
    const prenotazioniChannel = sb.channel('public:prenotazioni-waiter').on('postgres_changes', { event: '*', schema: 'public', table: 'prenotazioni' }, () => void fetchReservationsForDate()).subscribe();
    const ordiniNotifyChannel = sb.channel('public:ordini-notify-waiter').on('postgres_changes', { event: '*', schema: 'public', table: 'ordini' }, payload => { if (payload.eventType === 'INSERT') notifyNewOrder(); void fetchTables(); }).subscribe();
    return () => {
      sb.removeChannel(tablesChannel);
      sb.removeChannel(productsChannel);
      sb.removeChannel(ingredientsChannel);
      sb.removeChannel(prenotazioniChannel);
      sb.removeChannel(ordiniNotifyChannel);
    };
  }, []);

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
      setFoglio({ tipo: 'apri', id: table.id, coperti: (table.status === 'PRENOTATO' && prenotazione?.persone) || 2, prenotazione: table.status === 'PRENOTATO' ? prenotazione : undefined });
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
          setCart([{
            ...copertoProd,
            quantity: table.clienti || 2,
            addedIngredients: [],
            removedIngredients: [],
            notes: '',
            uniqueId: 'initial-coperto'
          }]);
        }
        setActiveTab('MENU');
      }
    })();
  };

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
    setFoglio(null);
    if (coperti === table.clienti) return;
    if (!IS_DEMO_MODE && supabase) {
      const { data, error } = await supabase.from('ordini').select('*').eq('nome_cliente', table.nome).eq('status', 'IN_ATTESA')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (error) {
        toast.addToast({ type: 'error', title: 'Coperti non cambiati', message: 'Controlla la connessione e riprova.', duration: 4000 });
        return;
      }
      if (data) {
        const prezzo = products.find(p => p.nome === COPERTO)?.prezzo ?? 0;
        localUpdateOrdiniRef.current = true;
        const dati = conCoperti(data, coperti, prezzo);
        await syncManager.pushOrder({ id: data.id, ...dati }, { base: baseDa(data) });
        setConti(prev => prev[table.nome] ? { ...prev, [table.nome]: { ...prev[table.nome], totale: dati.totale } } : prev);
        // La riga coperto è già salvata: non deve risultare "da inviare"
        if (selectedTable?.id === table.id) {
          const riga = cart.find(i => i.nome === COPERTO);
          if (riga) setSavedQtys(new Map(savedItemQtysRef.current).set(getItemKey(riga), coperti));
          if (baseRef.current) baseRef.current = { ...baseRef.current, carrello: conCoperti(baseRef.current, coperti, prezzo).carrello };
          versioneRef.current++;
        }
      }
      localUpdateTavoliRef.current = true;
      await syncManager.pushTableUpdate(table.id, { clienti: coperti });
    }
    const aggiorna = (righe: CustomizedItem[]) => righe.map(i => i.nome === COPERTO ? { ...i, quantity: coperti } : i);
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
    setFoglio(null);
    setTables(prev => prev.map(t => t.id === table.id ? updatedTable : t));
    setSelectedTable(updatedTable);
    baseRef.current = null;
    setActiveOrderId(null);
    setSavedQtys(new Map());
    setCurrentPortata('1');
    setTableApertura(prev => ({ ...prev, [table.id]: nowISO }));
    const copertoProd = products.find(p => p.nome === COPERTO) || MOCK_PRODUCTS.find(p => p.nome === COPERTO);
    setCart(copertoProd ? [{ ...copertoProd, quantity: covers, addedIngredients: [], removedIngredients: [], notes: '', uniqueId: 'initial-coperto' }] : []);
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
    setFoglio(null);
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
          clienti: from.clienti || 2,
          note: apertura ? setAperturaInNote(to.note, apertura) : to.note,
          ...(from.allergie ? { allergie: from.allergie } : {}),
        });
      }

      const apertura = tableApertura[from.id] || parseAperturaFromNote(from.note);
      setTables(prev => prev.map(t => {
        if (t.id === from.id) return { ...t, status: 'LIBERO' as const, clienti: 0, note: clearAperturaInNote(t.note), allergie: '' };
        if (t.id === to.id) return { ...t, allergie: from.allergie || '', status: 'OCCUPATO' as const, clienti: from.clienti || 2, note: apertura ? setAperturaInNote(t.note, apertura) : t.note };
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
      setFoglio(null);
      setTransferBusy(false);
    }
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

  const openCustomization = (product: Product) => {
    setEditingItem({
      ...product,
      quantity: 1,
      addedIngredients: [],
      removedIngredients: [],
      notes: '',
      uniqueId: newUniqueId(),
      portata: currentPortata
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
    setCart(prev => prev.filter(i => i.uniqueId !== uniqueId));
  };

  const addPaninoToCart = (item: CustomizedItem) => {
    setCart(prev => [...prev, item]);
  };

  const fullTotal = useMemo(
    () => roundCents(cart.reduce((sum, item) => sum + calculateItemPrice(item, ingredients), 0)),
    [cart, ingredients]
  );
  const total = applySconto(fullTotal, sconto);

  /** Cosa non è ancora stato inviato in cucina (per il pulsante INVIA e le etichette "NUOVO"). */
  const pending = useMemo(() => computePending(cart, savedQtys, ingredients), [cart, savedQtys, ingredients]);

  const rearScreen = useRearScreen({ table: selectedTable?.nome ?? null, cart, total });

  const saveOrder = async (skipPrint = false) => {
    if (!selectedTable || cart.length === 0 || orderActionBusy) return;
    
    if (IS_DEMO_MODE) {
      toast.addToast({ type: 'info', title: 'Demo', message: 'Comanda simulata (Modalità Demo)' });
      if (selectedTable) clearDraft(selectedTable.id);
      setCart([]);
      setSelectedTable(null);
      return;
    }

    localUpdateOrdiniRef.current = true;
    setOrderActionBusy(true);

    const isUpdate = !!activeOrderId;
    const printDeltaQty = localStorage.getItem('risto_print_delta_qty') === 'true';

    // AGGIORNA: calcola differenza e stampa solo novità (silenzioso)
    let printItems: CustomizedItem[] = [];
    if (!skipPrint) {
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
        // Prima volta: tutti i piatti sono nuovi
        printItems = cart.filter(i => i.categoria !== 'Servizio');
      }
    }

    try {
      const orderData = {
        nome_cliente: selectedTable.nome,
        orario_ritiro: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
        totale: total,
        status: 'IN_ATTESA' as const,
        carrello: cart.map(item => {
          const extras = item.addedIngredients.reduce((s, a) => s + a.prezzo, 0);
          const removals = item.removedIngredients.reduce((s, rName) => {
            const ing = ingredients.find(i => i.nome.toLowerCase() === rName.toLowerCase());
            return s + (ing?.prezzo_rimozione || 0);
          }, 0);
          return {
            nome: item.nome,
            quantity: item.quantity,
            prezzo_unitario: Math.max(0, item.prezzo + extras - removals),
            portata: item.portata,
            modifiche: {
              aggiunte: item.addedIngredients.map(a => a.nome),
              rimozioni: item.removedIngredients,
              note: item.notes
            }
          };
        }),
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
        const orderTime = new Date().toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        const salaCats = ['Bevande', 'Dolce', 'Dolci', 'Caffè e Liquori'];
        const cucinaItems = printItems.filter(i => !salaCats.includes(i.categoria));
        const salaItems = printItems.filter(i => salaCats.includes(i.categoria));
        const label = isUpdate ? `${selectedTable.nome} (AGGIUNTA)` : selectedTable.nome;
        // La cucina lavora solo sui fogli: se la comanda non esce bisogna saperlo subito.
        const failed: string[] = [];
        let reason: unknown;
        if (cucinaItems.length > 0) {
          await printKitchenViaAgent(cucinaItems, label, getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), orderTime, selectedTable.allergie || undefined)
            .catch((e: unknown) => { failed.push('cucina'); reason = e; });
        }
        if (salaItems.length > 0) {
          await printSalaViaAgent(salaItems, label, getPrintAgentUrl(), getPrinterIp(), getPrinterPort())
            .catch((e: unknown) => { failed.push('sala'); reason = e; });
        }
        if (failed.length > 0) toast.addToast(comandaNotPrintedToast(failed, reason, 'Comanda salvata'));
      }

      clearDraft(selectedTable.id);
      setActiveTab('RIEPILOGO');
      setConti(prev => ({ ...prev, [selectedTable.nome]: { piatti: cart.filter(i => i.nome !== COPERTO).reduce((s, i) => s + i.quantity, 0), totale: total, pagato } }));
      if (!skipPrint) toast.addToast({ type: 'success', title: printItems.length ? 'Comanda inviata' : 'Conto aggiornato', message: selectedTable.nome, duration: 2000 });
      rearScreen.pulse('saved');
    } catch {
      localUpdateOrdiniRef.current = false;
      localUpdateTavoliRef.current = false;
      toast.addToast({ type: 'error', title: 'Errore', message: 'Salvataggio comanda fallito' });
    } finally {
      setOrderActionBusy(false);
    }
  };

  // --- Reservation functions ---

  async function fetchReservationsForDate() {
    if (IS_DEMO_MODE || !supabase) return;
    const today = toLocalISODate();
    const { data } = await supabase
      .from('prenotazioni')
      .select('*')
      .eq('data', today)
      .in('status', ['CONFERMATA', 'ARRIVATA'])
      .order('ora', { ascending: true });
    if (data) setReservations(data);
  }

  /** Arrivati: con un tavolo libero si apre subito, altrimenti si segna solo la prenotazione. */
  async function handleCheckIn(res: Reservation) {
    const tavolo = tables.find(t => t.id === res.tavolo_id);
    if (tavolo && tavolo.status !== 'OCCUPATO') {
      setFoglio({ tipo: 'apri', id: tavolo.id, coperti: res.persone || 2, prenotazione: res });
      return;
    }
    if (!supabase) return;
    const { error } = await supabase.from('prenotazioni').update({ status: 'ARRIVATA' }).eq('id', res.id);
    if (error) toast.addToast({ type: 'error', title: 'Arrivo non segnato', message: 'Controlla la connessione e riprova.' });
    void fetchReservationsForDate();
  }

  function openReservation(reservation?: Reservation, table?: Tavolo) {
    setFoglio(null);
    setResForm(reservation
      ? { nome: reservation.nome, data: reservation.data, ora: (reservation.ora || '').slice(0, 5), persone: reservation.persone, note: reservation.note || '', tavolo_id: reservation.tavolo_id || undefined }
      : { nome: '', data: toLocalISODate(), ora: '20:00', persone: 2, note: '', tavolo_id: table?.id });
    setReservationModal({ open: true, reservation });
  }

  async function handleSaveReservation() {
    if (!supabase || !resForm.nome || !resForm.data || !resForm.ora) return;
    const payload = { ...resForm };
    const oldRes = reservationModal.reservation;
    if (!payload.tavolo_id) delete payload.tavolo_id;
    const { error } = oldRes
      ? await supabase.from('prenotazioni').update({ ...payload, tavolo_id: payload.tavolo_id ?? null }).eq('id', oldRes.id)
      : await supabase.from('prenotazioni').insert([payload]);
    if (error) {
      toast.addToast({ type: 'error', title: 'Prenotazione non salvata', message: 'Controlla la connessione e riprova.' });
      return;
    }
    await syncTableReservationStatus(oldRes?.tavolo_id, payload.tavolo_id);
    setReservationModal({ open: false });
    void fetchReservationsForDate();
    void fetchTables();
  }

  async function handleDeleteReservation() {
    if (!supabase || !reservationModal.reservation) return;
    const ok = await confirm({ title: 'Elimina prenotazione', message: `Eliminare la prenotazione per ${reservationModal.reservation.nome}?`, destructive: true });
    if (!ok) return;
    await supabase.from('prenotazioni').delete().eq('id', reservationModal.reservation.id);
    await syncTableReservationStatus(reservationModal.reservation.tavolo_id);
    setReservationModal({ open: false });
    void fetchReservationsForDate();
    void fetchTables();
  }

  /** Dal menu del tavolo: ogni voce chiude il menu e apre il suo foglio o la sua conferma. */
  function azioneTavolo(table: Tavolo, azione: AzioneTavolo) {
    if (azione === 'sposta' || azione === 'coperti' || azione === 'allergie' || azione === 'storico') { setFoglio({ tipo: azione, id: table.id }); return; }
    setFoglio(null);
    if (azione === 'preconto') void handlePreConto(table);
    else if (azione === 'ristampa') void handlePrint(table);
    else if (azione === 'chiudi') void closeTable(table);
    else void freeTable(table);
  }

  const mins = (t: Tavolo) => minutiDa(tableApertura[t.id], now);
  const quando = (t: Tavolo) => {
    const m = mins(t);
    return m === null ? '' : `, ${new Date(tableApertura[t.id]).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} (${durataBreve(m)})`;
  };
  const sottoTavolo = (t: Tavolo) => `${t.clienti || 0} ${t.clienti === 1 ? 'coperto' : 'coperti'}${quando(t)}`;
  const tavoloFoglio = foglio && (selectedTable?.id === foglio.id ? selectedTable : tables.find(t => t.id === foglio.id));
  const divisioneFoglio = tavoloFoglio && divisionePossibile(tavoloFoglio);
  const pranzo = !!currentUser && hasTurno(currentUser.id, toLocalISODate(), 'pranzo');
  const sera = !!currentUser && hasTurno(currentUser.id, toLocalISODate(), 'sera');

  if (loading) return (
    <div className="min-h-screen bg-charcoal flex items-center justify-center">
      <div className="relative">
        <div className="w-12 h-12 border-2 border-gold/30 border-t-gold rounded-full animate-spin" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-2 h-2 bg-gold rounded-full animate-pulse" />
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStartPull}
      onTouchMove={handleTouchMovePull}
      onTouchEnd={handleTouchEndPull}
      className="h-dvh overflow-hidden bg-charcoal text-white font-sans flex flex-col max-w-2xl mx-auto relative border-x border-surface"
    >
      
      {/* Pull-to-refresh indicator */}
      {pullRefreshDistance > 0 && !selectedTable && (
        <div
          className="absolute top-0 left-0 right-0 z-50 flex items-center justify-center bg-charcoal/90 backdrop-blur-sm border-b border-surface-light transition-all duration-100"
          style={{ height: pullRefreshDistance, transform: `translateY(0)` }}
        >
          <div className="flex items-center gap-3">
            {isRefreshing ? (
              <div className="w-5 h-5 border-2 border-gold border-t-transparent rounded-full animate-spin" />
            ) : (
              <RefreshCw
                size={18}
                className="text-gold transition-transform duration-200"
                style={{ transform: `rotate(${pullRefreshDistance * 3}deg)` }}
              />
            )}
            <span className="text-[12px] font-black uppercase tracking-widest text-gold">
              {isRefreshing ? 'AGGIORNAMENTO...' : 'RILASCIA PER AGGIORNARE'}
            </span>
          </div>
        </div>
      )}
      
      {!selectedTable ? (
        <>
          {activeSection === 'sala' ? (
            <SalaTelefono
              tavoli={tables} sala={activeRoom} conti={conti} bozze={new Set(Object.keys(tableDrafts))} apertura={tableApertura}
              prenotazioni={reservations} now={now} stampante={<PrinterStatusBadge />}
              onSala={setActiveRoom} onTavolo={t => void selectTable(t)} onAzioni={t => setFoglio({ tipo: 'azioni', id: t.id })} onArrivi={() => setActiveSection('arrivi')}
            />
          ) : activeSection === 'arrivi' ? (
            <ArriviTelefono prenotazioni={reservations} tavoli={tables} onNuova={() => openReservation()} onModifica={r => openReservation(r)} onArrivato={r => void handleCheckIn(r)} />
          ) : (
            <AltroTelefono
              key={turnoTick}
              user={currentUser}
              turno={pranzo && sera ? 'Pranzo e sera' : pranzo ? 'Pranzo' : sera ? 'Sera' : 'Non segnato'}
              inCoda={pendingSyncCount}
              onTurno={() => setTurnoModalOpen(true)}
              onConti={() => setBillsDayOpen(true)}
              onNovita={() => setShowChangelog(true)}
              onVai={path => navigate(path)}
              onEsci={async () => {
                const ok = await confirm({ title: 'Uscita', message: 'Uscire? Dovrai reinserire il PIN.' });
                if (ok) staffLogout();
              }}
            />
          )}
          <BarraTelefono
            sezione={activeSection}
            arrivi={reservations.filter(r => r.status === 'CONFERMATA').length}
            whatsapp={!currentUser || currentUser.role === 'admin' || currentUser.role === 'waiter'}
            onSezione={setActiveSection}
            onWhatsApp={() => navigate('/whatsapp')}
          />
        </>
      ) : activeTab === 'MENU' ? (
        <MenuTelefono
          tavolo={selectedTable} products={products} ingredients={ingredients} cart={cart} pending={pending} uscita={currentPortata} busy={orderActionBusy}
          onUscita={setCurrentPortata} onIndietro={() => setActiveTab('RIEPILOGO')}
          onAggiungi={addToCart} onTogliUno={removeOneOfProduct} onPersonalizza={openCustomization} onModifica={editCartItem}
          onTogliNuovi={i => togli(i, pending.newQtyById.get(i.uniqueId) || i.quantity)}
          onPanino={() => setPaninoModalOpen(true)} onFuoriMenu={() => setCustomItemModalOpen(true)} onInvia={() => void saveOrder()}
        />
      ) : (
        <ContoTelefono
          tavolo={selectedTable} sotto={sottoTavolo(selectedTable)} stato={<SyncStatusIndicator compact />}
          cart={cart} ingredients={ingredients} pending={pending} totale={total} busy={orderActionBusy} stampa={printBusy === 'conto'}
          note={[
            ...(sconto.tipo ? [`Sconto ${scontoLabel(sconto)}, prezzo pieno ${euro(fullTotal)}`] : []),
            ...(pagato > 0 ? [`Già pagati ${euro(pagato)}, restano ${euro(Math.max(0, total - pagato))}`] : []),
          ]}
          onIndietro={leaveTable} onAllergie={() => setFoglio({ tipo: 'allergie', id: selectedTable.id })} onPiatto={editCartItem}
          onCoperti={() => setFoglio({ tipo: 'coperti', id: selectedTable.id })} onPreConto={() => void handlePreConto(selectedTable)}
          onAzioni={() => setFoglio({ tipo: 'azioni', id: selectedTable.id })}
          onAggiungi={() => { setCurrentPortata('1'); setActiveTab('MENU'); }} onInvia={() => void saveOrder()}
        />
      )}

      {foglio && tavoloFoglio && (
        foglio.tipo === 'azioni' ? (
          <AzioniTavolo tavolo={tavoloFoglio} sotto={sottoTavolo(tavoloFoglio) + (conti[tavoloFoglio.nome] ? `, ${euro(conti[tavoloFoglio.nome].totale)}` : '')} onAzione={a => azioneTavolo(tavoloFoglio, a)} onChiudi={() => setFoglio(null)} />
        ) : foglio.tipo === 'apri' ? (
          <FoglioCoperti
            key={foglio.id} apertura tavolo={tavoloFoglio} iniziali={foglio.coperti} prenotazione={foglio.prenotazione}
            divisione={divisioneFoglio ? { nome: divisioneFoglio.nome, onCambia: () => void dividiTavolo(tavoloFoglio, foglio.prenotazione), inCorso: transferBusy } : undefined}
            onConferma={n => void openTable(tavoloFoglio, n, foglio.prenotazione)}
            onPrenotazione={() => openReservation(foglio.prenotazione, tavoloFoglio)}
            onChiudi={() => setFoglio(null)}
          />
        ) : foglio.tipo === 'coperti' ? (
          <FoglioCoperti key={foglio.id} apertura={false} tavolo={tavoloFoglio} iniziali={tavoloFoglio.clienti || 2} onConferma={n => void changeCovers(tavoloFoglio, n)} onChiudi={() => setFoglio(null)} />
        ) : foglio.tipo === 'allergie' ? (
          <FoglioAllergie key={foglio.id} tavolo={tavoloFoglio} onSalva={t => saveAllergie(tavoloFoglio, t)} onChiudi={() => setFoglio(null)} />
        ) : foglio.tipo === 'sposta' ? (
          <FoglioSposta tavolo={tavoloFoglio} tavoli={tables} occupato={transferBusy} onScegli={t => void handleTransferTable(tavoloFoglio, t)} onChiudi={() => setFoglio(null)} />
        ) : (
          <BillsHistoryModal open onClose={() => setFoglio(null)} variant="table" tableName={tavoloFoglio.nome} />
        )
      )}

      <ProductCustomizationModal
        isOpen={isModalOpen}
        editingItem={editingItem}
        ingredients={ingredients}
        products={products}
        variant="mobile"
        inCarrello={!!editingItem && cart.some(i => i.uniqueId === editingItem.uniqueId)}
        onRemove={() => { if (editingItem) removeFromCart(editingItem.uniqueId); setIsModalOpen(false); setEditingItem(null); }}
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
              uniqueId: newUniqueId(),
              portata: item.portata ?? currentPortata,
            };
            setCart(prev => [...prev.filter(i => i.uniqueId !== item.uniqueId), item, pairedItem]);
          }
          setIsModalOpen(false);
          setEditingItem(null);
        }}
      />

      <ChangelogModal isOpen={showChangelog} onClose={() => setShowChangelog(false)} />
      <BillsHistoryModal open={billsDayOpen} onClose={() => setBillsDayOpen(false)} variant="day" />

      <PaninoBuilderModal
        isOpen={paninoModalOpen}
        products={products}
        currentPortata={currentPortata}
        onClose={() => setPaninoModalOpen(false)}
        onSave={addPaninoToCart}
      />

      <CustomItemModal
        isOpen={customItemModalOpen}
        currentPortata={currentPortata}
        onClose={() => setCustomItemModalOpen(false)}
        onSave={addPaninoToCart}
      />

      {/* Turno Modal (marcatura pranzo/sera propria) */}
      {turnoModalOpen && currentUser && (
        <Dialog
          open
          onClose={() => setTurnoModalOpen(false)}
          label="Il tuo turno"
          closeOnOverlay={false}
          overlayClassName="z-[140] items-center p-6 bg-black/90 backdrop-blur-md animate-in fade-in duration-200"
          panelClassName="bg-surface border border-surface-light w-full max-w-sm rounded-[32px] shadow-2xl p-8"
        >
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-black italic uppercase text-white">Il tuo <span className="text-gold">Turno</span></h2>
              <button onClick={() => setTurnoModalOpen(false)} aria-label="Chiudi" className="p-2 bg-charcoal rounded-xl text-gray-400 hover:text-white border border-surface-light">
                <X size={18} />
              </button>
            </div>
            <p className="text-[12px] font-black text-gray-400 uppercase tracking-widest mb-5">
              {currentUser.name} · {new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
            <div key={turnoTick} className="grid grid-cols-2 gap-3">
              <button
                onClick={async () => {
                  const ok = await toggleTurno(currentUser.id, toLocalISODate(), 'pranzo');
                  if (!ok) toast.addToast({ type: 'error', title: 'Sync fallito', message: 'Impossibile salvare il turno sul server. Riprova.' });
                  setTurnoTick(t => t + 1);
                }}
                className={`py-6 rounded-2xl border-2 font-black text-sm uppercase tracking-widest transition-all active:scale-95 ${
                  hasTurno(currentUser.id, toLocalISODate(), 'pranzo') ? 'bg-gold border-gold text-black' : 'bg-charcoal border-surface-light text-gray-400'
                }`}
              >
                Pranzo
              </button>
              <button
                onClick={async () => {
                  const ok = await toggleTurno(currentUser.id, toLocalISODate(), 'sera');
                  if (!ok) toast.addToast({ type: 'error', title: 'Sync fallito', message: 'Impossibile salvare il turno sul server. Riprova.' });
                  setTurnoTick(t => t + 1);
                }}
                className={`py-6 rounded-2xl border-2 font-black text-sm uppercase tracking-widest transition-all active:scale-95 ${
                  hasTurno(currentUser.id, toLocalISODate(), 'sera') ? 'bg-gold border-gold text-black' : 'bg-charcoal border-surface-light text-gray-400'
                }`}
              >
                Sera
              </button>
            </div>
        </Dialog>
      )}

      {/* Reservation Create/Edit Modal */}
      {reservationModal.open && (
        <Dialog
          open
          onClose={() => setReservationModal({ open: false })}
          label={reservationModal.reservation ? 'Modifica prenotazione' : 'Nuova prenotazione'}
          closeOnOverlay={false}
          overlayClassName="z-[140] items-center p-4 bg-black/90 backdrop-blur-xl animate-in zoom-in duration-200"
          panelClassName="bg-surface border border-surface-light w-full max-w-sm rounded-[32px] shadow-2xl overflow-hidden"
        >
            <div className="p-5">
              <div className="flex justify-between items-center mb-5">
                <div>
                  <h2 className="text-lg font-black italic uppercase tracking-tighter text-white">{reservationModal.reservation ? 'Modifica' : 'Nuova'} <span className="text-gold">Prenotazione</span></h2>
                  <p className="text-[12px] font-black text-gray-400 uppercase tracking-widest mt-0.5">
                    {reservationModal.table ? `Tavolo: ${reservationModal.table.nome}` : 'Nessun tavolo assegnato'}
                  </p>
                </div>
                <button onClick={() => setReservationModal({ open: false })} aria-label="Chiudi" className="p-2 bg-charcoal rounded-xl text-gray-400 hover:text-white border border-surface-light">
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Nome Cliente</label>
                  <input type="text" placeholder="es. Mario Rossi" value={resForm.nome} onChange={e => setResForm({...resForm, nome: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3 text-sm text-white font-bold outline-none focus:border-gold transition-all" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Data</label>
                    <input type="date" value={resForm.data} onChange={e => setResForm({...resForm, data: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3 text-sm text-white font-bold outline-none focus:border-gold transition-all" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Ora</label>
                    <input type="time" value={resForm.ora} onChange={e => setResForm({...resForm, ora: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3 text-sm text-white font-bold outline-none focus:border-gold transition-all" />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Persone</label>
                  <div className="flex items-center justify-between bg-charcoal border border-surface-light rounded-xl p-1.5 px-3">
                    <button onClick={() => setResForm({...resForm, persone: Math.max(1, (resForm.persone || 2) - 1)})} className="w-8 h-8 bg-surface rounded-lg text-gold active:scale-90 text-sm">-</button>
                    <span className="text-xl font-black text-white">{resForm.persone}</span>
                    <button onClick={() => setResForm({...resForm, persone: (resForm.persone || 2) + 1})} className="w-8 h-8 bg-surface rounded-lg text-gold active:scale-90 text-sm">+</button>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Assegna Tavolo (Opzionale)</label>
                  <select
                    value={resForm.tavolo_id || ''}
                    onChange={e => setResForm({...resForm, tavolo_id: e.target.value || undefined})}
                    className="w-full bg-charcoal border border-surface-light rounded-xl p-3 text-sm text-white font-bold outline-none focus:border-gold transition-all appearance-none"
                  >
                    <option value="">Nessun tavolo</option>
                    {tables.map(t => (
                      <option key={t.id} value={t.id}>{t.nome} ({t.sala})</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Note</label>
                  <input type="text" placeholder="es. un seggiolone" value={resForm.note || ''} onChange={e => setResForm({...resForm, note: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3 text-sm text-white font-bold outline-none focus:border-gold transition-all" />
                </div>
                <div className="grid gap-2 mt-4">
                  <button onClick={handleSaveReservation} className="w-full bg-gold text-black font-black py-4 rounded-xl text-base shadow-xl active:scale-95 transition-all">
                    {reservationModal.reservation ? 'SALVA MODIFICHE' : 'CONFERMA PRENOTAZIONE'}
                  </button>
                  {reservationModal.reservation && (
                    <button onClick={handleDeleteReservation} className="w-full bg-red-500/10 text-red-500 font-black py-2.5 rounded-xl text-[12px] uppercase tracking-widest">
                      ELIMINA PRENOTAZIONE
                    </button>
                  )}
                </div>
              </div>
            </div>
        </Dialog>
      )}
    </div>
  );
}
