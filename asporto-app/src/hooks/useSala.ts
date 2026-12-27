import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import { syncManager } from '../lib/OfflineSync';
import { toLocalISODate } from '../lib/dateUtils';
import { MOCK_TABLES } from '../lib/MockData';
import type { Order, Reservation, Tavolo } from '../types/entities';
import { baseDa, type Incasso } from '../lib/comanda';

interface Dati { tavoli: Tavolo[]; prenotazioni: Reservation[]; ordini: Order[] }

/**
 * Tavoli, prenotazioni di oggi e conti aperti, aggiornati in tempo reale. Le scritture passano dalla coda
 * offline e si vedono subito: `overlay` rimette sopra ai dati del server quello che non è ancora partito.
 */
export function useSala() {
  const [dati, setDati] = useState<Dati>({ tavoli: IS_DEMO_MODE ? MOCK_TABLES : [], prenotazioni: [], ordini: [] });
  const [caricamento, setCaricamento] = useState(!IS_DEMO_MODE);
  /** Cambia quando cambia la coda: fa ricalcolare la vista */
  const [versioneCoda, setVersioneCoda] = useState(0);
  const ultimaRichiesta = useRef(0);

  const aggiorna = useCallback(async () => {
    if (IS_DEMO_MODE || !supabase) return;
    const n = ++ultimaRichiesta.current;
    const [t, p, o] = await Promise.all([
      supabase.from('tavoli').select('*').order('nome'),
      supabase.from('prenotazioni').select('*').eq('data', toLocalISODate()).order('ora'),
      supabase.from('ordini').select('*').eq('status', 'IN_ATTESA').order('created_at', { ascending: false }),
    ]);
    // Una risposta più vecchia arrivata in ritardo non deve sovrascrivere quella nuova
    if (n !== ultimaRichiesta.current) return;
    setDati(prev => ({
      tavoli: (t.data as Tavolo[] | null) ?? prev.tavoli,
      prenotazioni: (p.data as Reservation[] | null) ?? prev.prenotazioni,
      ordini: (o.data as Order[] | null) ?? prev.ordini,
    }));
    setCaricamento(false);
  }, []);

  useEffect(() => {
    void aggiorna();
    if (IS_DEMO_MODE || !supabase) return;
    const sb = supabase;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Una comanda tocca più tabelle: si rilegge una volta sola
    const presto = () => { clearTimeout(timer); timer = setTimeout(() => void aggiorna(), 150); };
    const canale = sb.channel('sala-tablet')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tavoli' }, presto)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'prenotazioni' }, presto)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ordini' }, presto)
      .subscribe();
    const coda = () => { setVersioneCoda(v => v + 1); presto(); };
    const visibile = () => { if (document.visibilityState === 'visible') presto(); };
    window.addEventListener('sync-status-changed', coda);
    document.addEventListener('visibilitychange', visibile);
    return () => {
      clearTimeout(timer);
      sb.removeChannel(canale);
      window.removeEventListener('sync-status-changed', coda);
      document.removeEventListener('visibilitychange', visibile);
    };
  }, [aggiorna]);

  const vista = useMemo(() => {
    void versioneCoda;
    return syncManager.overlay(dati.tavoli, dati.ordini);
  }, [dati, versioneCoda]);

  const salvaTavolo = useCallback((id: string, updates: Partial<Tavolo>, soloSeChiuso?: string) => {
    ultimaRichiesta.current++;   // una lettura già partita ha dati vecchi
    setDati(prev => ({ ...prev, tavoli: prev.tavoli.map(t => (t.id === id ? { ...t, ...updates } : t)) }));
    if (!IS_DEMO_MODE) void syncManager.pushTableUpdate(id, updates, soloSeChiuso);
  }, []);

  /** `ordine` = il conto come si vedeva a schermo: il server applica solo quello che cambia rispetto a lui */
  const salvaOrdine = useCallback((ordine: Order, updates: Partial<Order>, incasso?: Incasso) => {
    ultimaRichiesta.current++;
    setDati(prev => ({ ...prev, ordini: prev.ordini.map(o => (o.id === ordine.id ? { ...o, ...updates } : o)) }));
    if (!IS_DEMO_MODE) void syncManager.pushOrder({ id: ordine.id, ...updates }, { base: baseDa(ordine), incasso });
  }, []);

  const eliminaOrdini = useCallback((target: { id: string } | { nome_cliente: string }) => {
    ultimaRichiesta.current++;
    setDati(prev => ({ ...prev, ordini: prev.ordini.filter(o => ('id' in target ? o.id !== target.id : o.nome_cliente !== target.nome_cliente)) }));
    if (!IS_DEMO_MODE) void syncManager.deleteOpenOrders(target);
  }, []);

  return { tavoli: vista.tavoli, ordini: vista.ordini, prenotazioni: dati.prenotazioni, caricamento, aggiorna, salvaTavolo, salvaOrdine, eliminaOrdini };
}
