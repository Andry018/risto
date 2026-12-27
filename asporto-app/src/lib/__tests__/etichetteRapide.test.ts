import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ valore: null as string | null, giu: false, scritturaKo: false }));
vi.mock('../supabase', () => ({
  IS_DEMO_MODE: false,
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => db.giu ? { data: null, error: { message: 'rete' } } : { data: db.valore === null ? null : { valore: db.valore }, error: null } }) }),
      upsert: async (r: { valore: string }) => {
        if (db.giu || db.scritturaKo) return { error: { message: 'rete' } };
        db.valore = r.valore;
        return { error: null };
      },
    }),
  },
}));

const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v); },
  removeItem: (k: string) => { mem.delete(k); },
});

import { caricaRapide, leggiElenco, modificaRapide, rapideInLocale, unisciElenchi } from '../etichetteRapide';

const VECCHIA = 'risto_haccp_quick_buttons';
beforeEach(() => { mem.clear(); db.valore = null; db.giu = false; db.scritturaKo = false; });

describe('etichette rapide', () => {
  it('ignora valori rovinati e doppioni', () => {
    expect(leggiElenco('{rotto')).toEqual([]);
    expect(leggiElenco('["Ragù",3,""]')).toEqual(['Ragù']);
    expect(unisciElenchi(['Ragù'], ['RAGÙ', 'Basilico'])).toEqual(['Ragù', 'Basilico']);
  });

  it('unisce i pulsanti dei vecchi dispositivi senza perderne', async () => {
    db.valore = '["Ragù"]';
    mem.set(VECCHIA, '["Basilico"]');
    expect(await caricaRapide()).toEqual(['Ragù', 'Basilico']);
    expect(db.valore).toBe('["Ragù","Basilico"]');
    expect(mem.has(VECCHIA)).toBe(false);
  });

  it('se la scrittura fallisce tiene il vecchio elenco', async () => {
    db.scritturaKo = true;
    mem.set(VECCHIA, '["Basilico"]');
    expect(await caricaRapide()).toEqual(['Basilico']);
    expect(mem.get(VECCHIA)).toBe('["Basilico"]');
  });

  it('la modifica parte dall’elenco sul server, non da quello vecchio sullo schermo', async () => {
    db.valore = '["Ragù"]';
    await caricaRapide();
    db.valore = '["Ragù","Pesto"]'; // aggiunto da un altro dispositivo
    expect(await modificaRapide(e => [...e, 'Basilico'])).toEqual(['Ragù', 'Pesto', 'Basilico']);
  });

  it('un pulsante eliminato non torna', async () => {
    db.valore = '["Ragù","Basilico"]';
    await modificaRapide(e => e.filter(x => x !== 'Ragù'));
    expect(await caricaRapide()).toEqual(['Basilico']);
  });

  it('senza rete mostra la copia locale e non finge di salvare', async () => {
    db.valore = '["Ragù"]';
    await caricaRapide();
    db.giu = true;
    expect(await caricaRapide()).toEqual(['Ragù']);
    expect(await modificaRapide(e => [...e, 'X'])).toBeNull();
    expect(rapideInLocale()).toEqual(['Ragù']);
  });
});
