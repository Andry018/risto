import { describe, it, expect } from 'vitest';
import { applySconto, scontoFromOrder, scontoToOrder, sameSconto, NESSUNO_SCONTO } from '../sconto';

describe('sconto', () => {
  it('percentuale, fisso e assente', () => {
    expect(applySconto(50, { tipo: 'percentuale', valore: 10 })).toBe(45);
    expect(applySconto(50, { tipo: 'fisso', valore: 5 })).toBe(45);
    expect(applySconto(3, { tipo: 'fisso', valore: 5 })).toBe(0);
    expect(applySconto(50, NESSUNO_SCONTO)).toBe(50);
  });

  it('salvato e riletto dall\'ordine resta uguale', () => {
    const s = { tipo: 'percentuale' as const, valore: 10 };
    expect(sameSconto(scontoFromOrder(scontoToOrder(s)), s)).toBe(true);
  });

  it('togliere lo sconto lo toglie anche dal database', () => {
    expect(scontoToOrder(NESSUNO_SCONTO)).toEqual({ sconto_tipo: null, sconto_valore: null });
  });
});
