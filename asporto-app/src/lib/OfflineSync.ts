import { supabase } from './supabase';
import type { Order, Tavolo } from '../types/entities';
import { newUniqueId } from './id';
import type { BaseComanda, Incasso } from './comanda';

const QUEUE_KEY = 'risto_pending_sync';

export interface PendingOrder {
  id: string;
  data: Partial<Order>;
  /** CLOSE_ORDERS / DELETE_ORDERS agiscono sulle comande aperte: per `data.id` se c'è, altrimenti
   *  tutte quelle IN_ATTESA con `data.nome_cliente`. */
  type: 'INSERT' | 'UPDATE_ORDER' | 'TABLE_UPDATE' | 'CLOSE_ORDERS' | 'DELETE_ORDERS';
  tableId?: string;
  tableUpdates?: Partial<Tavolo>;
  /** UPDATE_ORDER: conto da cui si è partiti. Con questo il server unisce le modifiche invece di riscrivere */
  base?: BaseComanda;
  incasso?: Incasso;
  /** TABLE_UPDATE che libera il tavolo: vale solo se quest'ordine si è chiuso davvero */
  soloSeChiuso?: string;
  attempts?: number;
}

/** Risposta di `salva_comanda` (vedi la migrazione per il significato degli esiti) */
export interface EsitoComanda {
  id: string;
  esito: 'ok' | 'unito' | 'resta_aperto' | 'resto' | 'gia_chiuso' | 'dopo_chiusura';
  nome: string;
  importo?: number;
  resta?: number;
}
export const ESITO_COMANDA_EVENT = 'risto-esito-comanda';

/** Oltre questo tempo la richiesta si considera persa: senza limite una connessione "appesa"
 *  (Wi-Fi che cade a metà) bloccava la coda e lasciava il tasto Salva in attesa per sempre. */
const REQUEST_TIMEOUT_MS = 12_000;
/** Con ordini in coda si riprova da soli ogni tanto, senza aspettare il prossimo salvataggio. */
const RETRY_INTERVAL_MS = 15_000;

function withTimeout<T>(request: PromiseLike<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timeout richiesta al server')), REQUEST_TIMEOUT_MS);
    Promise.resolve(request).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

type Esito = 'ok' | 'rifiutato' | 'rete';

/** Un codice (SQLSTATE o PGRST…) vuol dire che il database ha risposto e ha rifiutato QUESTA scrittura.
 *  Senza codice il server non è raggiungibile: inutile provare le altre. */
function esitoFrom(error: { code?: string } | null): Esito {
  if (!error) return 'ok';
  return error.code ? 'rifiutato' : 'rete';
}

/** true se `b` riguarda gli stessi dati di `a` e quindi non può essere scritto prima di lui. */
function dipendeDa(a: PendingOrder, b: PendingOrder): boolean {
  if (b.soloSeChiuso && a.data.id === b.soloSeChiuso) return true;
  if (a.type === 'TABLE_UPDATE' || b.type === 'TABLE_UPDATE') return a.type === b.type && a.tableId === b.tableId;
  if (a.data.id && b.data.id) return a.data.id === b.data.id;
  // Almeno uno dei due agisce per nome del tavolo: se un nome manca, nel dubbio si aspetta
  return !a.data.nome_cliente || !b.data.nome_cliente || a.data.nome_cliente === b.data.nome_cliente;
}

/** Le vecchie versioni accodavano un ordine vuoto senza orario liberando un tavolo senza comanda:
 *  il DB lo rifiuta sempre e restava in coda per sempre. Non contiene nulla, si scarta. */
function isOrdineVuotoRotto(item: PendingOrder): boolean {
  return item.type === 'INSERT' && item.data?.orario_ritiro === '' && (item.data.carrello || []).length === 0;
}

class OfflineSync {
  private queue: PendingOrder[] = [];
  /** Serializza le drain così un secondo push aspetta il primo (evita UPDATE perso mentre isSyncing era true). */
  private drainTail: Promise<void> = Promise.resolve();
  private queueBusy = false;
  /** Conti che dovevano chiudersi ma sono rimasti aperti: il loro tavolo non va liberato */
  private rimastiAperti = new Set<string>();
  /** id chiesto → id vero, quando la comanda è finita su un conto che c'era già */
  private idVeri = new Map<string, string>();

  constructor() {
    this.loadQueue();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => void this.sync());
      // Il telefono torna in primo piano (o il server torna su senza che cambi lo stato "online"):
      // quello che è rimasto in coda riparte da solo.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.queue.length > 0) void this.sync();
      });
      setInterval(() => {
        if (this.queue.length > 0 && !this.queueBusy) void this.sync();
      }, RETRY_INTERVAL_MS);
      if (navigator.onLine) void this.sync();
    }
  }

  private loadQueue() {
    const saved = localStorage.getItem(QUEUE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as PendingOrder[];
        this.queue = parsed.map((item) =>
          (item as { type?: string }).type === 'UPDATE' && item.data?.id
            ? { ...item, type: 'UPDATE_ORDER' as const }
            : item
        ).filter((item) => !isOrdineVuotoRotto(item));
      } catch {
        this.queue = [];
      }
    }
  }

  private saveQueue() {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(this.queue));
    } catch (e) {
      // Memoria del browser piena o bloccata: la coda resta valida in memoria finché la pagina è aperta
      console.error('OfflineSync: impossibile salvare la coda su localStorage', e);
    }
  }

  /** Salvataggio che non cancella le modifiche degli altri. null = funzione non ancora nel DB
   *  (migrazione in ritardo): si scrive come prima. */
  private async salvaComanda(item: PendingOrder): Promise<Esito | null> {
    const { pagamenti, ...ordine } = item.data;
    void pagamenti;   // i pagamenti si aggiungono uno alla volta (incasso), mai riscritti
    const { data, error } = await withTimeout(supabase!.rpc('salva_comanda', {
      p_op: item.id, p_ordine: ordine, p_base: item.base ?? null, p_incasso: item.incasso ?? null, p_nuovo: item.type === 'INSERT',
    }));
    if (error?.code === 'PGRST202') return null;
    if (error) { console.error('Supabase Sync Error (salva_comanda):', error); return esitoFrom(error); }
    this.applicaEsito(item, data as EsitoComanda);
    return 'ok';
  }

  private applicaEsito(item: PendingOrder, r: EsitoComanda) {
    const chiesto = item.data.id as string;
    if (r.id !== chiesto) {
      this.idVeri.set(chiesto, r.id);
      for (const q of this.queue) {
        if (q === item) continue;
        if (q.data.id === chiesto) q.data = { ...q.data, id: r.id };
        if (q.soloSeChiuso === chiesto) q.soloSeChiuso = r.id;
      }
    }
    for (const id of [chiesto, r.id]) {
      if (r.esito === 'resta_aperto') this.rimastiAperti.add(id); else this.rimastiAperti.delete(id);
    }
    if (r.esito === 'resta_aperto') this.queue = this.queue.filter(q => q.soloSeChiuso !== r.id && q.soloSeChiuso !== chiesto);
    if (r.esito !== 'ok') window.dispatchEvent(new CustomEvent<EsitoComanda>(ESITO_COMANDA_EVENT, { detail: r }));
  }

  private async write(item: PendingOrder): Promise<Esito> {
    if (!supabase) return 'rete';
    try {
      if (item.type === 'TABLE_UPDATE') {
        const { error } = await withTimeout(supabase.from('tavoli').update(item.tableUpdates!).eq('id', item.tableId!));
        if (error) console.error('Supabase Sync Error (update tavolo):', error);
        return esitoFrom(error);
      }
      // Gli asporti e le vendite già chiuse non si uniscono a niente: restano scritture semplici
      const unibile = item.type === 'INSERT'
        ? item.data.status === 'IN_ATTESA' && !item.data.tipo
        : item.type === 'UPDATE_ORDER' && !!item.base;
      if (unibile) {
        const esito = await this.salvaComanda(item);
        if (esito) return esito;
      }
      if (item.type === 'INSERT') {
        // upsert (non insert) sull'id generato client-side: se un retry ripete questo insert
        // dopo un timeout la cui risposta si era persa (ma la insert originale era in realtà
        // andata a buon fine), riscrive la stessa riga invece di crearne una duplicata.
        let { error } = await withTimeout(supabase.from('ordini').upsert([item.data], { onConflict: 'id' }));
        // Colonna `tipo` non ancora nel DB (migrazione in ritardo): serve solo a distinguere gli asporti
        // nell'elenco, l'ordine va salvato lo stesso.
        if (error?.code === 'PGRST204' && item.data.tipo !== undefined && /'tipo'/.test(error.message)) {
          delete item.data.tipo;
          ({ error } = await withTimeout(supabase.from('ordini').upsert([item.data], { onConflict: 'id' })));
        }
        if (error) console.error('Supabase Sync Error (insert ordine):', error);
        return esitoFrom(error);
      }
      if (item.type === 'UPDATE_ORDER') {
        const { id, ...updates } = item.data as Partial<Order> & { id: string };
        const { error } = await withTimeout(supabase.from('ordini').update(updates).eq('id', id));
        if (error) console.error('Supabase Sync Error (update ordine):', error);
        return esitoFrom(error);
      }
      const query = item.type === 'DELETE_ORDERS'
        ? supabase.from('ordini').delete()
        : supabase.from('ordini').update({ status: 'COMPLETATO' });
      const filtered = item.data.id ? query.eq('id', item.data.id) : query.eq('nome_cliente', item.data.nome_cliente!);
      const { error } = await withTimeout(filtered.eq('status', 'IN_ATTESA'));
      if (error) console.error(`Supabase Sync Error (${item.type}):`, error);
      return esitoFrom(error);
    } catch (e) {
      console.error('OfflineSync: Sync failed for item', item.id, e);
      return 'rete';
    }
  }

  /**
   * Un giro sulla coda, in ordine. Ogni elemento viene provato al massimo UNA volta per giro (prima, col
   * server giù e 2+ elementi, il giro non finiva mai e il tasto Salva restava bloccato):
   *  - server irraggiungibile → il giro finisce, si riprova più tardi;
   *  - scrittura rifiutata dal DB → resta in coda e ferma solo quelle che dipendono da lei, mai riordinate.
   */
  private async drainQueue(): Promise<void> {
    if (!navigator.onLine || !supabase || this.queue.length === 0) {
      window.dispatchEvent(new CustomEvent('sync-status-changed'));
      return;
    }

    this.queueBusy = true;
    try {
      const fermi: PendingOrder[] = [];
      for (;;) {
        const item = this.queue.find((q) => !fermi.includes(q));
        if (!item) break;
        if (fermi.some((f) => dipendeDa(f, item))) { fermi.push(item); continue; }

        const esito = await this.write(item);
        if (esito === 'ok') {
          this.queue = this.queue.filter((q) => q.id !== item.id);
          this.saveQueue();
          continue;
        }
        item.attempts = (item.attempts || 0) + 1;
        this.saveQueue();
        if (esito === 'rete') break;
        fermi.push(item);
      }
    } finally {
      this.queueBusy = false;
      window.dispatchEvent(new CustomEvent('sync-status-changed'));
    }
  }

  /** Accoda insert/update di un ordine. Restituisce l'id dell'ordine (quello nuovo per gli insert):
   *  chi chiama DEVE usarlo come ordine attivo, altrimenti il salvataggio successivo crea un duplicato. */
  public async pushOrder(orderData: Partial<Order>, opts: { base?: BaseComanda | null; incasso?: Incasso } = {}): Promise<string> {
    // Un ordine nuovo riceve subito un id stabile: se il push va in retry (timeout di rete con
    // esito reale ambiguo), l'upsert in drainQueue userà lo stesso id invece di creare un duplicato.
    const isInsert = !orderData.id;
    const pending: PendingOrder = {
      id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Math.random().toString(36).substring(2, 11),
      data: isInsert ? { ...orderData, id: newUniqueId() } : orderData,
      type: isInsert ? 'INSERT' : 'UPDATE_ORDER',
      ...(opts.base ? { base: opts.base } : {}),
      ...(opts.incasso ? { incasso: opts.incasso } : {}),
    };
    this.queue.push(pending);
    this.saveQueue();
    this.drainTail = this.drainTail.then(() => this.drainQueue());
    await this.drainTail;
    const id = pending.data.id as string;
    return this.idVeri.get(id) ?? id;
  }

  /** true se la chiusura di questo conto è stata fermata perché nel frattempo era cresciuto */
  public rimastoAperto(id: string): boolean {
    return this.rimastiAperti.has(id);
  }

  /** Ci sono comande di questo tavolo non ancora arrivate al server? Finché è così, quello che si legge è vecchio. */
  public comandaInCoda(nomeTavolo: string, id?: string | null): boolean {
    return this.queue.some(q => q.type !== 'TABLE_UPDATE' && (q.data.nome_cliente === nomeTavolo || (!!id && q.data.id === id)));
  }

  /** `soloSeChiuso`: id del conto appena incassato. Se è rimasto aperto il tavolo non si libera. */
  public async pushTableUpdate(tableId: string, updates: Partial<Tavolo>, soloSeChiuso?: string) {
    if (soloSeChiuso && this.rimastiAperti.has(soloSeChiuso)) return;
    const pending: PendingOrder = {
      id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Math.random().toString(36).substring(2, 11),
      data: {},
      type: 'TABLE_UPDATE',
      tableId,
      tableUpdates: updates,
      ...(soloSeChiuso ? { soloSeChiuso } : {}),
    };
    this.queue.push(pending);
    this.saveQueue();
    this.drainTail = this.drainTail.then(() => this.drainQueue());
    await this.drainTail;
  }

  /** Chiude le comande aperte del tavolo registrandole come vendita (contano nei report). */
  public async closeTableOrders(nomeTavolo: string) {
    await this.pushOrdersAction('CLOSE_ORDERS', { nome_cliente: nomeTavolo });
  }

  /** Cancella le comande aperte (per tavolo o per id) senza registrare nulla. */
  public async deleteOpenOrders(target: { nome_cliente: string } | { id: string }) {
    await this.pushOrdersAction('DELETE_ORDERS', target);
  }

  private async pushOrdersAction(type: 'CLOSE_ORDERS' | 'DELETE_ORDERS', data: Partial<Order>) {
    this.queue.push({ id: newUniqueId(), type, data });
    this.saveQueue();
    this.drainTail = this.drainTail.then(() => this.drainQueue());
    await this.drainTail;
  }

  /** Dati letti dal server con sopra le scritture ancora in coda: senza rete si vede lo stato vero,
   *  non quello vecchio (un conto già chiuso non deve ricomparire da pagare). */
  public overlay(tavoli: Tavolo[], ordini: Order[]): { tavoli: Tavolo[]; ordini: Order[] } {
    for (const q of this.queue) {
      const suo = (o: Order) => (q.data.id ? o.id === q.data.id : o.nome_cliente === q.data.nome_cliente);
      if (q.type === 'TABLE_UPDATE') tavoli = tavoli.map(t => (t.id === q.tableId ? { ...t, ...q.tableUpdates } : t));
      else if (q.type === 'INSERT') ordini = [...ordini.filter(o => !suo(o)), { created_at: new Date().toISOString(), ...q.data } as Order];
      else if (q.type === 'UPDATE_ORDER') ordini = ordini.map(o => (suo(o) ? { ...o, ...q.data } : o));
      else ordini = ordini.filter(o => !suo(o));
    }
    return { tavoli, ordini: ordini.filter(o => o.status === 'IN_ATTESA') };
  }

  public getPendingCount() {
    return this.queue.length;
  }

  public getIsSyncing() {
    return this.queueBusy || this.queue.length > 0;
  }

  public async sync() {
    this.drainTail = this.drainTail.then(() => this.drainQueue());
    await this.drainTail;
  }
}

export const syncManager = new OfflineSync();
