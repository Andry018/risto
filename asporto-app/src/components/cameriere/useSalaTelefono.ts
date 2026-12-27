import { useEffect, useRef, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '../../lib/supabase';
import { MOCK_INGREDIENTS, MOCK_PRODUCTS, MOCK_TABLES } from '../../lib/MockData';
import { syncManager } from '../../lib/OfflineSync';
import { giaPagato } from '../../lib/conto';
import { COPERTO } from '../../lib/coperti';
import { toLocalISODate } from '../../lib/dateUtils';
import { notifyNewOrder } from '../../lib/notify';
import { roundCents } from '../../lib/priceUtils';
import { durataBreve, minutiDa } from '../../lib/tableStatus';
import { parseAperturaFromNote } from '../../lib/tableUtils';
import type { Ingredient, Order, Product, Reservation, Tavolo } from '../../types/entities';
import type { ContoTavolo } from './SalaTelefono';

/** Quello che il telefono sa del locale: tavoli, conti aperti, menu e arrivi di oggi, aggiornati in tempo reale. */
export function useSalaTelefono() {
  const [tables, setTables] = useState<Tavolo[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [conti, setConti] = useState<Record<string, ContoTavolo>>({});
  const [tableApertura, setTableApertura] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now);
  /** Numero dell'ultima lettura dei tavoli partita */
  const letturaRef = useRef(0);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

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

  /** "4 coperti, 20:10 (35 min)" */
  const sottoTavolo = (t: Tavolo) => {
    const m = minutiDa(tableApertura[t.id], now);
    const quando = m === null ? '' : `, ${new Date(tableApertura[t.id]).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} (${durataBreve(m)})`;
    return `${t.clienti || 0} ${t.clienti === 1 ? 'coperto' : 'coperti'}${quando}`;
  };

  return {
    tables, products, ingredients, reservations, conti, tableApertura, loading, now,
    setTables, setConti, setTableApertura,
    fetchTables, fetchProducts, fetchIngredients, fetchInitialData, fetchReservationsForDate, sottoTavolo,
  };
}

export type SalaCameriere = ReturnType<typeof useSalaTelefono>;
