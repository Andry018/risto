import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { EsitoComanda } from '../OfflineSync';
import type { BaseComanda } from '../comanda';

type Args = { p_op: string; p_ordine: Record<string, unknown>; p_base: unknown; p_incasso: unknown; p_nuovo: boolean };
let rpc: Args[] = [];
let tavoli: Record<string, unknown>[] = [];
let scritture: string[] = [];
let rispondi: (a: Args) => { data?: Partial<EsitoComanda>; error?: { code?: string; message: string } | null } = () => ({});

vi.mock('../supabase', () => ({
  supabase: {
    rpc: async (_n: string, a: Args) => {
      rpc.push(structuredClone(a));
      const r = rispondi(a);
      return { error: r.error ?? null, data: r.error ? null : { id: a.p_ordine.id, esito: 'ok', nome: 'T1', ...r.data } };
    },
    from: (t: string) => ({
      upsert: async () => { scritture.push(`${t} upsert`); return { error: null }; },
      update: (d: Record<string, unknown>) => ({ eq: async () => { scritture.push(`${t} update`); if (t === 'tavoli') tavoli.push(d); return { error: null }; } }),
    }),
  },
}));

const base: BaseComanda = { carrello: [], nome_cliente: 'T1', status: 'IN_ATTESA', sconto_tipo: null, sconto_valore: null };
const nuova = { nome_cliente: 'T1', orario_ritiro: '20:00', status: 'IN_ATTESA' as const, carrello: [], totale: 10 };
const incasso = { id: 'p1', importo: 10, metodo: 'contanti' as const, at: '2026-12-28T20:00:00Z' };
const GIU = { error: { message: 'Failed to fetch', code: '' } };

async function coda() { vi.resetModules(); return (await import('../OfflineSync')).syncManager; }

describe('salvataggio per differenza', () => {
  beforeEach(() => {
    localStorage.clear(); rpc = []; tavoli = []; scritture = []; rispondi = () => ({});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('manda la base e ripete lo stesso id di operazione a ogni tentativo', async () => {
    const s = await coda();
    rispondi = () => GIU;
    await s.pushOrder({ id: 'o1', totale: 5 }, { base });
    rispondi = () => ({});
    await s.sync();
    expect(rpc).toHaveLength(2);
    expect(rpc[1].p_op).toBe(rpc[0].p_op);
    expect(rpc[1].p_base).toEqual(base);
    expect(s.getPendingCount()).toBe(0);
  });

  it('tavolo già aperto da un altro: restituisce l\'id vero e lo usa anche per quello che è in coda', async () => {
    const s = await coda();
    rispondi = () => GIU;
    const id = await s.pushOrder(nuova);
    await s.pushOrder({ id, totale: 12 }, { base });
    rispondi = a => (a.p_nuovo ? { data: { id: 'vero', esito: 'unito' } } : {});
    rpc = [];
    await s.sync();
    expect(rpc.map(r => r.p_ordine.id)).toEqual([id, 'vero']);
    expect(await s.pushOrder(nuova)).toBe('vero');
  });

  it('conto cresciuto mentre si incassava: il tavolo non si libera, né subito né dalla coda', async () => {
    const s = await coda();
    const avvisi: EsitoComanda[] = [];
    const ascolta = (e: Event) => avvisi.push((e as CustomEvent<EsitoComanda>).detail);
    window.addEventListener('risto-esito-comanda', ascolta);
    const chiudi = () => s.pushOrder({ id: 'o1', status: 'COMPLETATO', pagamenti: [incasso] }, { base, incasso });
    const libera = () => s.pushTableUpdate('t1', { status: 'LIBERO' }, 'o1');
    rispondi = () => ({ data: { esito: 'resta_aperto', importo: 10, resta: 5 } });
    await chiudi(); await libera();
    expect(tavoli).toEqual([]);
    expect(s.rimastoAperto('o1')).toBe(true);

    const poi = rispondi;
    rispondi = () => GIU;
    await chiudi(); await libera();
    rispondi = poi;
    await s.sync();
    expect(tavoli).toEqual([]);
    expect(s.getPendingCount()).toBe(0);
    expect(avvisi.map(a => a.esito)).toEqual(['resta_aperto', 'resta_aperto']);
    // I pagamenti si aggiungono, non si riscrivono
    expect(rpc[0].p_ordine).not.toHaveProperty('pagamenti');
    expect(rpc[0].p_incasso).toEqual(incasso);

    rispondi = () => ({});
    await chiudi(); await libera();
    expect(tavoli).toEqual([{ status: 'LIBERO' }]);
    window.removeEventListener('risto-esito-comanda', ascolta);
  });

  it('chiusura rifiutata dal DB: il tavolo aspetta', async () => {
    const s = await coda();
    rispondi = () => ({ error: { code: '42501', message: 'no' } });
    await s.pushOrder({ id: 'o1', status: 'COMPLETATO' }, { base, incasso });
    await s.pushTableUpdate('t1', { status: 'LIBERO' }, 'o1');
    expect(tavoli).toEqual([]);
    expect(s.getPendingCount()).toBe(2);
  });

  it('funzione non ancora nel DB: scrive come prima', async () => {
    const s = await coda();
    rispondi = () => ({ error: { code: 'PGRST202', message: 'not found' } });
    await s.pushOrder(nuova);
    await s.pushOrder({ id: 'o1', totale: 5 }, { base });
    expect(scritture).toEqual(['ordini upsert', 'ordini update']);
  });

  it('asporti e vendite già chiuse restano scritture semplici', async () => {
    const s = await coda();
    await s.pushOrder({ ...nuova, tipo: 'asporto' });
    await s.pushOrder({ ...nuova, status: 'COMPLETATO' });
    expect(rpc).toHaveLength(0);
    expect(scritture).toEqual(['ordini upsert', 'ordini upsert']);
  });

  it('sa se ci sono comande di quel tavolo ancora da spedire', async () => {
    const s = await coda();
    rispondi = () => GIU;
    await s.pushOrder(nuova);
    expect(s.comandaInCoda('T1')).toBe(true);
    expect(s.comandaInCoda('T2')).toBe(false);
  });
});
