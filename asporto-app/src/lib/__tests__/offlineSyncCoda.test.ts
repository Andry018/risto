import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;
type Err = { message: string; code?: string } | null;
let ordini: Row[] = [];
let tavoli: Row[] = [];
let chiamate = 0;
/** Decide l'errore di ogni scrittura: senza `code` = server irraggiungibile, con `code` = rifiutata dal DB */
let errore: (table: string, op: string, data: Row) => Err = () => null;

function filtro(table: string, op: string, data: Row) {
  const conds: [string, unknown][] = [];
  const q = {
    eq(col: string, val: unknown) { conds.push([col, val]); return q; },
    then(resolve: (r: { error: Err }) => unknown) {
      chiamate++;
      const error = errore(table, op, data);
      if (!error) {
        const rows = table === 'ordini' ? ordini : tavoli;
        const match = (r: Row) => conds.every(([c, v]) => r[c] === v);
        if (op === 'delete') ordini = ordini.filter(r => !match(r));
        else rows.filter(match).forEach(r => Object.assign(r, data));
      }
      return Promise.resolve({ error }).then(resolve);
    },
  };
  return q;
}

vi.mock('../supabase', () => ({
  supabase: {
    // DB senza salva_comanda: qui si prova la coda con le scritture semplici
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'non trovata' } }),
    from: (table: string) => ({
      upsert: async ([row]: Row[]) => {
        chiamate++;
        const error = errore(table, 'upsert', row);
        if (!error) ordini = [...ordini.filter(r => r.id !== row.id), { ...row }];
        return { error };
      },
      update: (data: Row) => filtro(table, 'update', data),
      delete: () => filtro(table, 'delete', {}),
    }),
  },
}));

const GIU: Err = { message: 'TypeError: Failed to fetch', code: '' };
const RIFIUTO: Err = { message: 'invalid input syntax for type time', code: '22007' };
const comanda = (nome: string, totale = 10) => ({ nome_cliente: nome, orario_ritiro: '20:00', status: 'IN_ATTESA' as const, carrello: [], totale });

async function nuovaCoda() {
  vi.resetModules();
  return (await import('../OfflineSync')).syncManager;
}

describe('coda di sincronizzazione', () => {
  beforeEach(() => {
    localStorage.clear();
    ordini = []; tavoli = [{ id: 't1', status: 'OCCUPATO' }]; chiamate = 0; errore = () => null;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('col server giù e più elementi in coda ogni giro finisce, con un solo tentativo', async () => {
    const sync = await nuovaCoda();
    errore = () => GIU;
    const id = await sync.pushOrder(comanda('T1'));
    await sync.pushOrder({ id, totale: 20 });
    for (let i = 0; i < 20; i++) {
      const prima = chiamate;
      await sync.sync();
      expect(chiamate - prima).toBe(1);
    }
    errore = () => null;
    await sync.sync();
    expect(sync.getPendingCount()).toBe(0);
    expect(ordini).toEqual([expect.objectContaining({ id, totale: 20 })]);
  });

  it('una scrittura rifiutata non blocca gli altri tavoli e non viene scavalcata dalle sue modifiche', async () => {
    const sync = await nuovaCoda();
    errore = (_t, op, data) => (op === 'upsert' && data.nome_cliente === 'T1' ? RIFIUTO : null);
    const id = await sync.pushOrder(comanda('T1'));
    await sync.pushOrder({ id, totale: 20 });
    await sync.pushOrder(comanda('T2'));
    expect(ordini.map(o => o.nome_cliente)).toEqual(['T2']);
    expect(sync.getPendingCount()).toBe(2);
    errore = () => null;
    await sync.sync();
    expect(ordini.find(o => o.id === id)?.totale).toBe(20);
  });

  it('chiudi tavolo registra la vendita, solo per le comande aperte di quel tavolo', async () => {
    const sync = await nuovaCoda();
    await sync.pushOrder(comanda('T1', 42));
    await sync.pushOrder(comanda('T2'));
    await sync.closeTableOrders('T1');
    expect(ordini.find(o => o.nome_cliente === 'T1')).toMatchObject({ status: 'COMPLETATO', totale: 42 });
    expect(ordini.find(o => o.nome_cliente === 'T2')?.status).toBe('IN_ATTESA');
  });

  it('libera tavolo cancella la comanda aperta ma non le vendite già registrate', async () => {
    const sync = await nuovaCoda();
    await sync.pushOrder({ ...comanda('T1', 5), status: 'COMPLETATO' });
    await sync.pushOrder(comanda('T1', 42));
    await sync.deleteOpenOrders({ nome_cliente: 'T1' });
    expect(ordini.map(o => o.totale)).toEqual([5]);
  });

  it('chiusura fatta offline: alla ripresa non tocca la comanda dei clienti successivi', async () => {
    const sync = await nuovaCoda();
    errore = () => GIU;
    await sync.pushOrder(comanda('T1', 1));
    await sync.closeTableOrders('T1');
    await sync.pushTableUpdate('t1', { status: 'LIBERO' });
    await sync.pushOrder(comanda('T1', 2));
    errore = () => null;
    await sync.sync();
    expect(ordini.map(o => [o.totale, o.status])).toEqual([[1, 'COMPLETATO'], [2, 'IN_ATTESA']]);
    expect(tavoli[0].status).toBe('LIBERO');
  });

  it("scarta l'ordine vuoto senza orario lasciato in coda dalle vecchie versioni", async () => {
    localStorage.setItem('risto_pending_sync', JSON.stringify([
      { id: 'x', type: 'INSERT', data: { id: 'o', nome_cliente: 'T1', orario_ritiro: '', carrello: [], totale: 0, status: 'COMPLETATO' } },
    ]));
    expect((await nuovaCoda()).getPendingCount()).toBe(0);
  });
});
