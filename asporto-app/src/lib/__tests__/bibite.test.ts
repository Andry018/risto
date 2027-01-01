import { describe, expect, it } from 'vitest';
import type { Product } from '../../types/entities';
import { dividiFormato, gruppiBibite } from '../bibite';
import { disegnaPizza } from '../pizzaDisegno';

const b = (nome: string, prezzo: number, sottocategoria = '') => ({ id: nome, nome, prezzo, sottocategoria, categoria: 'Bevande', disponibile: true, ingredienti: [] }) as Product;

describe('bibite del menu', () => {
  it.each([
    ['Coca Cola Vetro (33 cl)', 'Coca Cola', 'Vetro 33 cl'], ['Coca Cola 1L', 'Coca Cola', '1 litro'], ['Vino Bianco ( Quartino ) ', 'Vino Bianco', 'Quartino'],
    ['Vino Rosso 1/2 lt', 'Vino Rosso', 'Mezzo litro'], ['Birra spina piccola (20 cl)', 'Birra spina', 'Piccola 20 cl'], ['Nastro Azzurro 33 cl NA', 'Nastro Azzurro analcolica', '33 cl'],
    ['Aglianico Tre Daniele', 'Aglianico Tre Daniele', ''], ['Lattina', 'Lattina', ''],
  ])('%s', (nome, base, formato) => { expect(dividiFormato(nome)).toMatchObject({ base, formato }); });

  it('unisce i formati dal più piccolo e non perde nessun prodotto', () => {
    const tutte = [b('Coca Cola 1L', 3.5, 'Bibite'), b('Coca Cola Lattina (33 cl)', 2, 'Bibite'), b('Vino Rosso frizzante 1 lt', 8), b('Vino Rosso Frizzante (Quartino )', 2, 'Vini della Casa'), b('Igea 33 cl', 4, 'Senza Glutine'), b('Ghiaccio', 1)];
    const gruppi = gruppiBibite(tutte);
    expect(gruppi.map(g => g.nome)).toEqual(['Bibite', 'Birre in bottiglia', 'Vini della casa', 'Altro']);
    expect(gruppi[0].voci[0].formati.map(f => f.prodotto.prezzo)).toEqual([2, 3.5]);
    expect(gruppi[2].voci).toHaveLength(1);
    expect(gruppi[1].voci[0].nota).toBe('Senza glutine');
    expect(gruppi.flatMap(g => g.voci.flatMap(v => v.formati))).toHaveLength(tutte.length);
  });
});

describe('disegno della pizza', () => {
  it('è sempre uguale, resta dentro il bordo e cambia base con gli ingredienti', () => {
    const d = disegnaPizza('Diavola', ['Pomodoro', 'Mozzarella', 'Salame Piccante']);
    expect(d).toEqual(disegnaPizza('Diavola', ['Pomodoro', 'Mozzarella', 'Salame Piccante']));
    expect(d.pezzi.every(p => Math.hypot(p.x, p.y) < 78)).toBe(true);
    expect(disegnaPizza('Bianca', ['Mozzarella']).base).not.toBe(d.base);
    expect(disegnaPizza('Mimosa', ['Pomodorini']).base).not.toBe(d.base);
    expect(disegnaPizza('Boh', ['Ingrediente mai visto']).pezzi).toEqual([]);
  });
});
