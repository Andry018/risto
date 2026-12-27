import { describe, it, expect } from 'vitest';
import { divisionePossibile } from '../tavoliDivisi';
import type { Tavolo } from '../../types/entities';

const t = (over: Partial<Tavolo>) => ({ nome: 'Tavolo 7', shape: 'RECTANGLE', status: 'LIBERO', nome_intero: null, ...over } as Tavolo);

describe('divisionePossibile', () => {
  it('ogni tavolo rettangolare libero o prenotato si divide', () => {
    for (const n of ['6', '7', '20', '28']) expect(divisionePossibile(t({ nome: `Tavolo ${n}` }))).toEqual({ nome: `Dividi in ${n}A e ${n}B`, azione: 'dividi' });
    expect(divisionePossibile(t({ status: 'PRENOTATO' }))?.azione).toBe('dividi');
    expect(divisionePossibile(t({ nome: 'Sala feste' }))?.nome).toBe('Dividi in Sala feste A e Sala feste B');
  });
  it('non i tavoli piccoli né quelli occupati', () => {
    expect(divisionePossibile(t({ shape: 'SQUARE' }))).toBeNull();
    expect(divisionePossibile(t({ status: 'OCCUPATO' }))).toBeNull();
  });
  it('una metà si può riunire, non dividere ancora', () => {
    expect(divisionePossibile(t({ nome: 'Tavolo 6B', shape: 'SQUARE', nome_intero: 'Tavolo 6' }))).toEqual({ nome: 'Riunisci il tavolo 6', azione: 'riunisci' });
    expect(divisionePossibile(t({ nome: 'Tavolo 6B', status: 'OCCUPATO', nome_intero: 'Tavolo 6' }))).toBeNull();
  });
});
