import { describe, it, expect } from 'vitest';
import { statoTavolo, durataBreve, nomeCorto, ATTENTION_MINUTES } from '../tableStatus';

describe('stato dei tavoli', () => {
  it('occupato diventa "da controllare" solo oltre la soglia', () => {
    expect(statoTavolo({ status: 'OCCUPATO' }, null)).toBe('occupato');
    expect(statoTavolo({ status: 'OCCUPATO' }, ATTENTION_MINUTES - 1)).toBe('occupato');
    expect(statoTavolo({ status: 'OCCUPATO' }, ATTENTION_MINUTES)).toBe('ritardo');
    expect(statoTavolo({ status: 'LIBERO' }, 500)).toBe('libero');
    expect(statoTavolo({ status: 'PRENOTATO' }, null)).toBe('prenotato');
  });

  it('durata e nome corti', () => {
    expect([0, 55, 95].map(durataBreve)).toEqual(['ora', "55'", '1h35']);
    expect(['Tavolo 12', 'T3', 'tav. 4b', 'Veranda', 'Tavolo grande'].map(nomeCorto)).toEqual(['12', '3', '4b', 'Veranda', 'Tavolo grande']);
  });
});
