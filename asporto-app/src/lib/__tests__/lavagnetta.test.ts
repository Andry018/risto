import { describe, it, expect } from 'vitest';
import { nonScritti, prezzoRiga, righeDaFoto, rigaValida, type PiattoLetto } from '../lavagnetta';
import type { Product } from '../../types/entities';

const p = (id: string, nome: string, prezzo: number, categoria = 'Primi'): Product => ({ id, nome, prezzo, categoria, disponibile: false, ingredienti: [] });
const MENU = [p('1', 'Orecchiette ragù bianco', 8.5), p('2', 'Parmigiana ', 8, 'Antipasti'), p('3', 'COPERTO', 2, 'Servizio'), p('4', 'Trancio di salmone', 0, 'Secondi')];
const letto = (over: Partial<PiattoLetto>): PiattoLetto => ({ nome: 'X', prezzo: 10, nomeMenu: '', categoria: 'Primi', sicuro: true, ...over });
const righe = (...l: Partial<PiattoLetto>[]) => righeDaFoto(l.map(letto), MENU, ['Antipasti', 'Primi', 'Secondi']);

describe('righeDaFoto', () => {
  it('trova il piatto anche con accenti, maiuscole e spazi diversi, e tiene il prezzo della lavagnetta', () => {
    const [a, b] = righe({ nome: 'ORECCHIETTE RAGU BIANCO', prezzo: 9 }, { nome: 'Parmig. melanzane', nomeMenu: 'Parmigiana' });
    expect(a).toMatchObject({ prodottoId: '1', prezzo: '9,00', accettata: true });
    expect(b.prodottoId).toBe('2');
  });
  it('un piatto che non c\'è è nuovo; una voce di menu inventata o il coperto non contano', () => {
    const r = righe({ nome: 'Risotto' }, { nome: 'Zuppa', nomeMenu: 'Non esiste' }, { nome: 'Coperto' });
    expect(r.map(x => x.prodottoId)).toEqual(['', '', '']);
  });
  it('senza prezzo usa quello del menu ma chiede di controllare', () => {
    const [a, b] = righe({ nome: 'Parmigiana', prezzo: null, sicuro: false }, { nome: 'Trancio di salmone', prezzo: null, sicuro: false });
    expect(a).toMatchObject({ prezzo: '8,00', accettata: false });
    expect(b.prezzo).toBe('');
    expect(rigaValida(b)).toBe(false);
  });
  it('lo stesso piatto letto due volte: il secondo resta da controllare', () => {
    expect(righe({ nome: 'Parmigiana' }, { nome: 'parmigiana' }).map(r => r.accettata)).toEqual([true, false]);
  });
  it('categoria sconosciuta: da scegliere, quindi non accettato', () => {
    expect(righe({ nome: 'Risotto', categoria: 'Boh' })[0]).toMatchObject({ categoria: '', accettata: false });
  });
  it('prezzi scritti a mano', () => {
    expect(['12', '12,5', '12.50', '', 'abc', '12,555', '1e3'].map(prezzo => prezzoRiga({ prezzo }))).toEqual([12, 12.5, 12.5, NaN, NaN, NaN, NaN]);
  });
});

describe('nonScritti', () => {
  it('solo piatti di cucina disponibili e non accettati: mai pizze, fritti, dolci e bevande', () => {
    const acceso = (id: string, categoria: string): Product => ({ ...p(id, id, 5, categoria), disponibile: true });
    const menu = [acceso('a', 'Antipasti'), acceso('b', 'Primi'), acceso('c', 'Secondi'), acceso('d', 'Contorni'), acceso('e', 'Pizze Rosse'), acceso('f', 'Fritti'), acceso('g', 'Dolci'), acceso('h', 'Bevande'), p('i', 'i', 5, 'Primi')];
    expect(nonScritti(menu, new Set(['b'])).map(x => x.id)).toEqual(['a', 'c', 'd']);
  });
});
